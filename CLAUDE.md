# CLAUDE.md — Guide du projet Zephium

Zephium est un navigateur open source (MPL-2.0) écrit en Rust sur le moteur web natif de l'OS :
**WKWebView (WebKit) sur macOS, WebView2 sur Windows**. Ce n'est **pas** un fork de Chromium ni de
Firefox. Architecture : **Tauri 2 + Wry** pour la coquille native, cœur Rust lourd, interface
**Svelte 5** (Vite, Tailwind v4), bloqueur natif basé sur le fork de
[adblock-rust](https://github.com/brave/adblock-rust) de Brave, extensions Chrome (MV3), et
**Work**, un canvas où des agents IA travaillent de façon visible.

Priorités dans l'ordre (CONTRIBUTING.md) : **sécurité > performance > UX > qualité du code**.
Zéro télémétrie, aucun compte requis, données locales. Plates-formes : macOS (Apple Silicon) et
Windows 10/11 uniquement — **Linux est refusé au démarrage** (exit 1).

---

## 1. Carte du projet

```
/
├── Cargo.toml              Workspace Cargo (members: crates/*, desktop, xtask)
├── crates/                 28 crates Rust (le cœur)
├── desktop/                Racine de composition Tauri (crate zephium-desktop) — SEUL crate qui touche tauri
├── frame/                  Frontend Svelte 5 (app chrome | panel | onboarding)
├── vendor/                 6 crates natives VENDUES (forks de sécurité) — NE PAS TOUCHER
├── patches/                Patch pnpm (braces@3.0.3 — limite de récursion AST)
├── scripts/                Scripts de release/signature/QA
├── xtask/                  Automatisation : `cargo xtask ci` = LA porte de CI
├── eval/                   Protocoles d'évaluation agentic / suites Work (holdout, scellées)
├── assets/                 Blocker-seed (EasyList/EasyPrivacy), logo, sky, sons
├── docs/                   Documentation d'architecture, sécurité, design
└── .github/                CI, release (dmg/NSIS + SignPath), templates
```

### Architecture en une phrase (FCIS + actor)
Le domaine est **pur** (`zephium-core`, zéro I/O, `#![forbid(unsafe_code)]`) ; `zephium-app` est
l'**acteur shell** : un thread possède tout l'état, les commandes UI et les événements moteur
entrent dans une **file FIFO bornée**, les effets sortent par des **ports** (engine, store,
blocker), et des **projections** révisionnées sont émises vers les webviews privilégiées.
Flux unidirectionnel : `intent UI → IPC → commande → réduction → (store | effets | événements) → projections`.

### Zones de confiance (docs/security-model.md)
1. **Zone 1 — Processus Rust** (de confiance) : état autoritaire, persistance, fenêtres.
2. **Zone 2 — Webviews applicatives** (`main` chrome + `panel`) : assets locaux uniquement,
   incognito, surface de commandes Tauri restreinte, CSP stricte.
3. **Zone 3 — Onglets web** (non fiable) : webviews Wry brutes, **aucun pont IPC**, aucun
   protocole custom ; contenu dans les processus sandbox de l'OS.
4. **Extensions** : zone non privilégiée distincte, un principal natif non réutilisable par
   extension, contenu script uniquement dans les mondes isolés du moteur.

---

## 2. Rôle des dossiers et crates

### crates/ (toutes préfixées `zephium-`, version 0.1.0)

**Fondation pure (aucune I/O) :**
- `zephium-core` — le cœur pur : domaines en tranches (`items`, `profiles`, `spaces`, `session`,
  `history`, `downloads`, `permissions`, `blocker`, `navigation`, `layout`, `commands`, `work/*`…),
  agrégats + invariants, ports (`ports/engine.rs` : trait `Engine` ~60 méthodes + enum
  `EngineEvent` ~56 variantes ; `ports/store.rs`, `ports/blocker.rs`, `chrome.rs`). Dépend d'aucun
  autre crate interne. `src/commands.rs` : registre des commandes (ids stables `tab.close`,
  `space.next`…) qui alimente menus, palette, raccourcis configurables.
- `zephium-ipc` — contrat typé frontend↔backend : DTOs + `enum Projection` (Items, Tab, Favicons,
  WorkChanged, BlockerStatus, Profiles…). Pur data ; le codegen TS vit dans desktop.
- `zephium-page-assist` — cœur pur de l'assistant « Ask Zephium » (prompts, citations, stream).
- `zephium-decision` — réponses probabilistes typées (modèle JEV) pour la prise de décision agent.
- `zephium-agentic` — noyau fonctionnel des agents navigateur : fournisseurs OpenAI/Anthropic
  (`agent_provider`), superviseur, politiques, sémantique, journaux d'exécution, leases profils.

**Acteur et coquille :**
- `zephium-app` — l'actor shell : file de commandes (`actor/mod.rs`, `mailbox.rs`), machine à
  états `shell/*` (~40 modules : `operations`, `effects`, `engine_events`, `projections`,
  `blocker`, `webext`, `profile_deletion`, `work*`…). Seul crate qui joint core + ipc + ports +
  agents. Features : `work-runtime`, `work-execution`, `agentic-browser`…
- `zephium-engine` — adaptateur Wry : implémente le trait `Engine` ; `host/*` (construction,
  navigation, profils, content rules, downloads, http auth, webext…), et les stages natifs par
  plate-forme `platform/{macos,windows,linux}/stage.rs`. **Le seul endroit avec `unsafe`** (FFI
  objc2/webview2-com), chaque bloc justifié. Contient aussi les adaptateurs de contexte agent
  (`agent_context.rs`) et 9 binaires de probes natifs (feature-gated).

**Bloqueur :**
- `zephium-blocker` — worker de compilation borné des listes ABP/uBlock sur le fork vendu
  `adblock 0.13.2` ; refuse scriptlets/redirects ; conversion WebKit JSON (feature `webkit`).
- `zephium-blocker-update` — packages de filtres authentifiés (HTTPS origine fixe / TUF via `tough`).
- `zephium-blocker-service` — coordination production : seed release embarquée, barrière
  activation↔compilation, thread de maintenance.
- `zephium-update-transport` — transport HTTPS à origine fixe (reqwest) + fetch Chrome Web Store.

**Extensions :**
- `zephium-webext` — neutre : vérification CRX3, extraction zip sûre, manifest, permissions,
  couche de compatibilité.
- `zephium-webext-macos` — runtime natif `WKWebExtensionController` (un contrôleur par profil).
- `zephium-webext-windows` — qualification uniquement (runtime WebView2 non intégré au produit).

**Agents / Work :**
- `zephium-agent-runtime` — exécution suspendue/reprise des runs agent (mailbox bornée, sink
  d'événements natifs, transfert one-time du port navigateur).
- `zephium-agent-controller` — contrôleurs sémantiques autorisés par politique (`terra.rs`,
  navigation/formulaires/inspection/décision).
- `zephium-agent-provider-transport` — façade fine sur le transport fournisseurs.
- `zephium-agent-model-catalog` — catalogue immuable des modèles first-party Terra/Luna + prix.
- `zephium-work-composition` — composition desktop de scénarios Work (qualification, sans Tauri).
- `zephium-terra-macos-probe` — binaire de probe live (exclu de la release).
- `zephium-mcp` — client MCP borné (rmcp 3.5) : serveurs stdio/HTTP, secrets via coffre OS.

**Services :**
- `zephium-store` — persistance SQLite (rusqlite bundled, WAL, synchronous=FULL) derrière un
  actor dédié : `meta.sqlite` + **une base par profil** (`profile-{id}.sqlite`), migrations,
  FTS5, journaux (suppression de profil).
- `zephium-notes` — notes Markdown en fichiers possédés (index + watcher).
- `zephium-import` — lecture import depuis Chrome/Firefox/Safari/Arc/Zen (lecture pure).
- `zephium-private-fs` — primitives FS fail-closed pour données privées (ACL Windows, fd macOS).
- `zephium-credentials` — coffre OS (Credential Manager Windows / Keychain macOS), zeroize.
- `zephium-account` — compte Zephium optionnel (sign-in email, plans/usage) vers origine fixe.
- `zephium-voice` — dictée Work-bar (WASAPI / SFSpeechRecognizer, jamais écrite sur disque).

### desktop/ — `zephium-desktop` (racine de composition Tauri)
- `src/lib.rs` (~9 600 lignes) : `run()`, ~270 commandes Tauri enregistrées via **tauri-specta**
  (`specta_builder()`), émission des événements `zephium:*`, hardening des webviews privilégiées
  (`harden_privileged`), plancher de sécurité runtime (`enforce_runtime_security_floor`).
- `tauri.conf.json` : `productName: "Zephium"`, `identifier: "app.zephium"`, fenêtre `main` avec
  `"create": false` (Rust construit toutes les fenêtres, vérifié par build.rs), updater minisign.
- Overlays : `tauri.dev.conf.json` (`app.zephium.dev` / « Zephium Dev »), `tauri.windows.conf.json`
  (NSIS), `tauri.macos.conf.json` (DMG), `tauri.linux.conf.json` (product name DOIT rester
  `app.zephium` — validé par build.rs), 4 configs QA.
- Plate-formes : `src/platform/windows.rs` (plancher WebView2, UDF par génération, caption
  custom, menus), `src/platform/macos.rs` (plancher WebKit, fenêtre native, swipe),
  refusal Linux dans `lib.rs:6325`. `Entitlements.plist` (caméra/mic/location), `Info.plist`.
- `default_browser/windows.rs` : clés registre `StartMenuInternet\Zephium`, PROG_ID `ZephiumURL`.

### frame/ — frontend Svelte 5
- MPA : `browser.html` (label `main`), `panel.html` (label `panel` = launcher), `onboarding.html`.
- Couches (imposées par eslint-plugin-boundaries) : `app → features → session → domain → shared`.
- État : singletons Svelte 5 runes (`domain/*.svelte.ts`), snapshot + deltas ; bootstrap avec
  retries ; les événements natifs `zephium:*` sont des CustomEvents de fenêtre (PAS l'API event
  Tauri — le panel ne peut pas s'abonner à l'état de main).
- Commandes : bindings générés `frame/src/shared/ipc/bindings.ts` (7 650 lignes, « ne pas éditer
  à la main ») — régénérer avec `cargo test -p zephium-desktop export_typescript_bindings`.
- Composants clés : `features/sidebar`, `features/tabs`, `features/address` (omnibox),
  `features/newtab`, `features/settings`, `features/work` (canvas @xyflow/svelte + elkjs),
  `features/assist` (Ask), `features/notes|tasks|time`, `features/search` (launcher panel),
  `features/webext` (gestionnaire d'extensions).
- Branding frontend : `frame/public/zephium-icon.png`, `zephium-text.svg`, `zephium-wordmark.svg`,
  `src/shared/brand/BrandMark`, `messages/en.json` + 11 locales (« About Zephium », « Ask
  Zephium… », « Sign in to Zephium »…).
- Tests : Vitest (unit + component via Playwright), colocated `tests/`, budgets de bundle.

### vendor/ — forks de sécurité VENDUS (exclus du workspace, branchés par `[patch.crates-io]`)
| Crate | Amont | Pourquoi vendu (résumé) |
|---|---|---|
| `adblock` | adblock-rust 0.13.2 | matcher borné, conversion WebKit faillible, provenance verrouillée (UPSTREAM_FILES.toml + hashes) |
| `tao` 0.35.1 | — | 1 seul patch : WM_NCCALCSIZE fullscreen Windows |
| `tauri` 2.11.3 | — | incognito Linux reste non persistant (décision pure testée) |
| `tauri-runtime-wry` | 2.11.3 | construction/teardown transactionnels, fail-closed GTK |
| `tauri-plugin-updater` 2.10.1 | — | publication atomique macOS, signature minisign Windows avec version liée |
| `wry` 0.55.1 | — | ~24 patchs : permissions/IPC deny-by-default, isolation process Linux, teardown COM/HWND Windows, IPC 64 KiB, picker fichier macOS |

Chaque crate vendu porte `UPSTREAM.md`, `FORK.toml` (patchs déclarés), `REBASE.md` (procédure de
mise à jour à 2 relecteurs), `Cargo.lock` figé. **Ne jamais modifier** : `cargo xtask
check-blocker-security-fork` et `check-security-fork-locks` échouent au moindre écart, et des
invariants de sécurité (incognito, permissions fail-closed, teardown) y sont encodés.

### Autres
- `patches/braces@3.0.3.patch` — seul correctif pnpm : limite de profondeur AST 128
  (GHSA-vfj7-8cjw-p6xm) ; l'exception d'audit dans `scripts/ci/audit-dependencies.mjs` ne vaut
  QUE pour ce patch — le retirer réintroduit la vulnérabilité.
- `scripts/` — `require-supported-platform.mjs` (refuse Linux), signature macOS
  (`dev-sign-run.sh`), `sign-windows-updater` (xtask), audit npm, qualification Windows
  (PowerShell), tests des assets moteur JS.
- `xtask/` — `cargo xtask ci` : frontières architecturales → planchers moteur → exceptions
  d'advisories → gates forks vendus → fmt → clippy (-D warnings) → tests workspace (qui
  régénèrent bindings.ts) → `pnpm --dir frame check` + build + check:styles.
- `eval/` — protocoles d'évidence agentic-browsing, suites Work holdout/scellées (JSON immuables).
- `assets/` — `blocker-seed/v1/` (EasyList + EasyPrivacy gzip, catalog.json, NOTICE CC-BY-SA-3.0,
  régénérables via `cargo xtask update-blocker-seed`), `brand/zephium-logo.png`, sky, sons,
  kept-sites (icônes *.rgba).
- `.github/` — `ci.yml`, `release.yml` (dmg signé/notarisé macOS ; NSIS signé SignPath Windows ;
  release draft), `publish-stable.yml`, `components.yml`, `nightly.yml`, `codeql.yml` ;
  `.github/assets/` (logo + captures README).

---

## 3. Flux principaux (tracés dans le code)

### 3.1 Ouverture d'un onglet
`commands.tabsOpen()` (frame `domain/tabs/tabs.svelte.ts:115`, bindings générés) → commande Tauri
`tabs_open` (`desktop/src/lib.rs:2790`) → opération id + ledger → `Command::Open` dans la FIFO de
l'acteur → `shell/operations.rs:305` → `shell/tabs.rs:155` crée l'`Item` (ULID, section Today) →
`Items::ensure_view` (`zephium-core/src/items.rs:530`) n'émet `Effect::CreateView` que si l'onglet
a une URL (**onglet neuf = zéro webview**, paresseux) → `shell/effects.rs` applique la porte
bloqueur puis `engine.create_view` (`zephium-engine/src/host/construction.rs:94`) → projection
`Items`/`Tab` → événements Tauri `zephium:items` / `zephium:tab` (`desktop/src/lib.rs:238-254`).

### 3.2 Chargement d'une page (navigation)
Omnibox `AddressField.svelte` → `commands.tabsNavigate` → `Command::Navigate` →
`shell/operations.rs:591` → `zephium-core/src/navigation.rs` : `classify()` + `is_allowed()` —
**seuls http, https et exactement `about:blank` passent** ; MAX_URL_BYTES = 8 KiB ; identifiants
dans l'URL, hôtes réservés (`asset.localhost`, `ipc.localhost`, `tauri.localhost`), `file:`,
`javascript:` et schémas externes rejetés ; texte interdit jamais envoyé au moteur de recherche
(DuckDuckGo) → `Effect::Navigate` → `Engine::navigate` (`engine/lib.rs:2408`) →
`host/navigation.rs:752` re-vérifie la politique (défense en profondeur), epoch de navigation →
load natif (WebView2/WKWebView) → callbacks natifs (`EngineEventIngress`) → `Command::Engine` →
`shell/engine_events.rs` (TitleChanged/UrlChanged/LoadingChanged) → projections `zephium:tab`.

### 3.3 Blocage d'une requête (bloqueur)
Activation : `blockerSetEnabled` → `Command::SetFocusedContentBlockerEnabled` →
`shell/blocker.rs:153` → service (`zephium-blocker-service/src/lib.rs:78`, seed release
authentifiée par défaut) → worker de compilation (`zephium-blocker/src/worker.rs:406` sur le fork
`vendor/adblock`) → génération de politique exacte, non-wrapping → `engine.install_content_rules`
(`host/content_rules.rs:185`, la création de vue est REFUSÉE avant qu'une politique ne soit
installée) → par plate-forme :
- **Windows** : matcher synchrone `WebResourceRequested`
  (`platform/windows/content_filter.rs:223`), bloc = réponse 403 vide no-store ;
- **macOS** : JSON déclaratif compilé en `WKContentRuleList`
  (`platform/macos/content_filter.rs`).
v1 = réseau uniquement (pas de filtrage cosmétique au niveau requête, pas de proxy MITM).

### 3.4 Installation d'une extension Chrome
UI de revue (`features/webext`) → `webExtensionPrepare` / `webExtensionConfirm`
(`desktop/src/webext/mod.rs:320/342`) → acquisition CRX depuis les hôtes Google
(`desktop/src/webext/imp/install.rs:39`, id épinglé à la fiche Chrome Web Store) → vérification
CRX3 + signature liée à l'id (`zephium-webext/src/crx.rs:69`) → préparation/compat
(`zephium-webext/src/prepare.rs:130`) → `Command::SetWebExtensions` → `shell/webext.rs:54` →
runtime natif : **macOS** `WKWebExtensionController` (`zephium-webext-macos`, attaché par
`WKWebViewConfiguration`) ; **Windows** `ICoreWebView2BrowserExtension`
(`host/webext_windows.rs:200`). Accès par site via projections `WebExtensionAccessRequest`
(`zephium:web-extension-access` → `webExtensionAnswerAccess`).

### 3.5 Lancement d'un agent Work
Canvas `WorkWorkspace.svelte` → `commands.workCall(profile, call)` → `desktop/src/work_product.rs:501`
(borne de taille, timeout 8 s) → `Command::WorkDocument` → `crates/zephium-app/src/work.rs`
(`WorkPorts::admit`) → `PendingAgentRuntime::spawn_suspended_with_controller`
(`zephium-agent-runtime/src/runtime.rs`) + port navigateur natif `AgentRuntimeBrowser` →
contrôleur Terra (`zephium-agent-controller/src/terra.rs`) → appels modèles via
`zephium-agent-provider-transport`/`zephium-agentic` (OpenAI/Anthropic ou entrées first-party
Terra/Luna du `zephium-agent-model-catalog`) ; clés API dans le coffre OS
(`zephium-credentials`) ; MCP via `zephium-mcp` ; outils fichiers via `zephium-private-fs` →
événements de retour → projections `zephium:work-changed` / `zephium:work-environment-changed` →
canvas. **Isolation** : les pages agent/work sont des vues possédées distinctes — Windows :
contrôleurs WebView2 dédiés aux noms de profil `agent-{ProfileId}` / `work-{hex}`
(`platform/windows/agent_context.rs:1560+`) ; macOS : `WKWebsiteDataStore` par identifiant.

### 3.6 Gestion des profils
`profilesCreate/Switch/Delete` → commandes Tauri (`desktop/src/lib.rs:3471+`) →
`shell/profile_roster.rs:137` (Profile ULID + Space initial) → stockage : `meta.sqlite` + une
base par profil (`zephium-store/src/hub/mod.rs:406`) → partition webview
(`Partition::{Persistent,Ephemeral}`, `zephium-core/src/ports/engine.rs:77`) : macOS
`WKWebsiteDataStore` par identifiant, Windows UDF partagée avec `SetProfileName` par profil ;
**Incognito** = `with_incognito(true)`, jamais persisté ; **suppression** = journal durable AVANT
toute effacement natif (`shell/profile_deletion.rs:103`, `zephium-store/src/hub/deletion.rs:14`),
reprise possible après crash.

---

## 4. Commandes de build et de test

```sh
# Setup
corepack enable && pnpm install --frozen-lockfile   # Node 24 (voir .node-version)

# Dev (refuse Linux; utilise le profil app.zephium.dev, ne touche pas l'app installée)
pnpm dev                 # = tauri dev --config tauri.dev.conf.json (Vite sur :1420)

# Vérifications ciblées (itération)
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test -p <crate> --locked
pnpm --dir frame check   # typecheck + eslint(boundaries) + stylelint + prettier + knip + tests unit

# Porte complète (lent, gourmand) — ce que CI exécute
cargo xtask ci

# Régénérer les bindings TS après un changement de contrat IPC
cargo test -p zephium-desktop export_typescript_bindings
# (ne JAMAIS éditer frame/src/shared/ipc/bindings.ts à la main ; CI échoue sur drift)

# Frontend seuls
pnpm --dir frame build && pnpm --dir frame check:styles
pnpm --dir frame test:component

# Divers
cargo xtask update-blocker-seed     # rafraîchir EasyList/EasyPrivacy
cargo xtask sign-windows-updater    # signature updater Windows
```

Release (tag `v*`) : macOS dmg signé + notarié, Windows NSIS signé via SignPath, signatures
minisign updater, publication en draft puis `publish-stable.yml`. Voir `.github/RELEASE.md`.

---

## 5. Règles de prudence

1. **vendor/ est intouchable en pratique.** Ce sont des forks de sécurité relus, pas des caches.
   Toute modification casse `xtask` (locks, hashes UPSTREAM_FILES.toml) ou réintroduit des
   vulnérabilités connues. Mise à jour = procédure REBASE.md (2 relecteurs, tests natifs packagés).
2. **patches/braces@3.0.3.patch** est la seule mitigation acceptée de GHSA-vfj7-8cjw-p6xm ;
   l'exception d'audit npm ne couvre que ce patch exact.
3. **Le code généré n'est jamais édité à la main** : `frame/src/shared/ipc/bindings.ts`,
   `work-constants.ts`, `theme-presets.json`, `frame/src/shared/i18n/` (paraglide — `pnpm run i18n`).
4. **Frontières CI-imposées** : core pur (pas d'I/O, pas d'unsafe) ; seul `desktop` connaît tauri ;
   `unsafe` confiné à `zephium-engine` (+# Safety) ; réseau centralisé (garantie zéro-télémétrie
   structurelle — aucun ajout qui « phone home » ne sera accepté).
5. **Licence** : MPL-2.0 (`LICENSE`). Les listes embarquées EasyList/EasyPrivacy sont CC-BY-SA-3.0
   avec attribution obligatoire (`assets/blocker-seed/v1/NOTICE` — « upstream authors do not
   endorse Zephium ») ; `desktop/tauri.conf.json` déclare `MPL-2.0 AND CC-BY-SA-3.0`. **Le nom
   Zephium et le logo ne sont PAS sous MPL** (README §License) : un fork doit les remplacer.
6. **Sécurité** : vulnérabilités en privé uniquement (SECURITY.md). Tout changement touchant une
   frontière de confiance nécessite un test du côté « deny ».
7. Windows non signé : SmartScreen affichera un avertissement (More info → Run anyway).

## 6. Spécificités plate-forme et points fragiles

- **Windows/WebView2** : plancher de runtime WebView2 (doc active
  `docs/windows-webview2-security-review-2026-10-24.md`, revue requise avant expiration CI) ;
  interfaces COM exigées (`ICoreWebView2_18/25`, Settings3-5, Environment10) ; UDF par génération
  sous `privileged-runtime`/`web-content/private-runtime` avec preuve de sortie de processus
  (Environment5/PID/HANDLE) ; « incognito n'écrit jamais un octet » n'est **pas** garanti sur
  Windows ; caption/menus custom (bug d'input des enfants layerés Win8+) ; registre
  `StartMenuInternet\Zephium` pour navigateur par défaut.
- **macOS/WebKit** : « loi de fer » anti-conflit curseur (jamais deux webviews interactives
  superposées → **tiling, jamais d'overlap**) ; stage NSView natif qui pose les splits dans le
  passage de layout AppKit ; plancher macOS 14 / Safari 26 ; entitlements + Info.plist usage
  descriptions ; broker de permissions page (feature `macos-page-permission-prompts`, défaut).
- **Fragile** : `desktop/src/lib.rs` (9 600 lignes, tout y passe) ; `zephium-engine`
  (unsafe + plate-formes) ; le pipeline de suppression de profil (journal) ; la politique de
  navigation (ne pas assouplir) ; les planchers moteur datés (CI les fait expirer).

## 7. Rebranding — fichiers à modifier

Le nom/logo Zephium ne sont pas sous MPL : un fork doit les changer. Touchpoints :

**Configuration produit (cœur du rebranding) :**
- `desktop/tauri.conf.json` — productName, identifier `app.zephium`, homepage, copyright,
  publisher, endpoint updater GitHub, `zephium-media:` dans les 2 CSP, noms de fichiers licence.
- `desktop/tauri.dev.conf.json` — `app.zephium.dev` / « Zephium Dev ».
- `desktop/build.rs` — `LINUX_APP_ID`, `DEVELOPMENT_IDENTIFIER`, identités QA, `ZEPHIUM_BUILD_REVISION`.
- `desktop/tauri.linux.conf.json` + `desktop/linux/zephium.desktop.hbs` (product name = id, validé).
- `desktop/windows/installer-hooks.nsh` — clés registre.
- `desktop/Cargo.toml` (`zephium-desktop`), `desktop/package.json` (`@zephium/desktop`),
  `Cargo.toml` racine + 28 `crates/*/Cargo.toml` (noms `zephium-*`, si on va jusque-là).
- `desktop/Info.plist`, `desktop/Entitlements.plist` (descriptions d'usage).

**Icônes / visuel :**
- `desktop/icons/` (icon.ico/.icns/.png, ensemble 32→512, StoreLogo…), `desktop/installer/`
  (dmg-background.jpg, nsis-*.bmp), `assets/brand/zephium-logo.png`, `.github/assets/logo.png`
  + captures webp, `frame/public/zephium-icon*.png`, `zephium-text.svg`, `zephium-wordmark.svg`,
  `frame/src/shared/brand/BrandMark`.

**Textes / i18n :**
- `frame/messages/en.json` + les 11 autres locales (« About Zephium », « Ask Zephium… »,
  « Sign in to Zephium », « Zephium AI », erreurs session/assist) puis `pnpm run i18n`.
- Chaînes Rust : `desktop/src/lib.rs` (message Linux, noms d'événements `zephium:*`), 
  `desktop/src/default_browser/windows.rs` (« Zephium », « ZephiumURL »), `desktop/src/help.rs`
  (zephium.app/docs…), `desktop/src/updates.rs`, `desktop/src/account.rs`
  (`https://staging-api.zephium.app` + base API dans `zephium-account`).

**Docs / web :**
- `README.md` + 11 traductions `docs/readme/README.*.md` (hotspot dense : URLs zephium.app,
  github.com/zephium-browser, Discord, X @CryntaDev, YouTube), `docs/*.md` (nombreux), `.github/`
  (workflows : noms d'artefacts `Zephium-*.dmg`/`.exe`, slug SignPath `zephium`, RELEASE.md,
  templates), `docs/design/interface.md:72` (handle « Crynta »).

⚠️ Ne pas renommer à la légère : les noms de schéma `zephium-media:`, les événements `zephium:*`,
les identifiants `app.zephium*` et le contenu de `zephium.desktop.hbs` sont **validés par
build.rs/xtask** — changer l'un impose de changer la validation en même temps.
