# REBRANDING.md — Plan détaillé de création de notre version

> Remplacer l'identité « Zephium » par la nôtre, sans casser le build, en respectant les
> licences. Branche de travail : `perso`. Ce document est la référence exécution ;
> le contexte général est dans [CLAUDE.md](CLAUDE.md).

## 0. Inventaire mesuré (grep du 2026-10-30)

Occurrences de la marque « Zephium » (majuscule, chaînes visibles) :

| Zone | Fichiers concernés | Occurrences marque | Nature |
|---|---|---|---|
| `frame/messages/` | 13 fichiers de locale | **2 082** | Textes UI (« About Zephium », « Ask Zephium… »…) |
| `frame/src/` | 184 fichiers (dont ~80 tests) | 225 | Composants + tests qui figent les chaînes |
| `desktop/src/` | 91 fichiers hors tests | 150 | Chaînes produit, événements, liens |
| `docs/` | 38 fichiers | 553 | Documentation + 13 traductions README |
| `.github/` | 10 fichiers | 59 | Workflows release, artefacts, SignPath |
| `desktop/*.conf.json` + `build.rs` | 15 configs + build.rs | ~30 | Identifiants bundle, updater, CSP |
| `xtask/` | 19 fichiers | 11 | Gates CI (identités validées) |
| `crates/` | 850 fichiers | ~0 marque | Noms de crates `zephium-*` = phase 2 |

⚠️ **13 locales, pas 11** : `en, fr, de, es, it, ja, ko, pt-BR, ru, tr, uk, zh-CN, zh-TW`.

---

## 1. Vague 0 — Décisions (blocantes, côté humain)

1. **Nouveau nom** → dérive : nom produit, identifiant bundle (`app.<nom>`), PROG_ID Windows,
   nom de schéma média, préfixe d'événements (si phase 2).
2. **Logo** : un PNG/SVG carré ≥512px + idéalement un wordmark. Je génère toutes les déclinaisons.
3. **Domaine** : site web, page docs/changelog, domaine de mise à jour.
4. **Updater** : ⚠️ DÉCISION CRITIQUE. Tant qu'on n'a pas notre propre serveur de releases :
   **couper** (`createUpdaterArtifacts: false`, supprimer plugin endpoint/pubkey). Si on garde
   l'endpoint de Zephium, le navigateur se mettra à jour TOUT SEUL vers LEUR build.
5. **Compte « Zephium AI »** : garder le système (il faut un backend à nous, cf.
   `desktop/src/account.rs:1506` défaut `https://staging-api.zephium.app` + base dans
   `crates/zephium-account`) ou masquer la feature. Par défaut : masquer.
6. **Signatures de release** : on n'a ni certificat Apple Developer ni SignPath → on neutralise
   `release.yml`/`publish-stable.yml` (build non signé local seulement).

## 2. Vague 1 — Identité produit (d'abord, car verrouillée par build.rs)

Règle d'or : **identifiant et sa validation changent TOUJOURS dans le même commit**.

| # | Fichier | Changements exacts |
|---|---|---|
| 1.1 | `desktop/tauri.conf.json` | `productName: "Zephium"` → notre nom ; `identifier: "app.zephium"` → `app.<nom>` ; `app.windows[].title` ; `bundle.publisher`, `bundle.copyright` (© 2026 notre entité), `bundle.homepage` ; `bundle.license: "MPL-2.0 AND CC-BY-SA-3.0"` **À GARDER** ; ressources `licenses/Zephium-MPL-2.0.txt` (renommer fichier + référence) ; **CSP ×2 : `zephium-media:` / `http://zephium-media.localhost`** → notre schéma (⚠️ doit correspondre à `desktop/src/media.rs` SCHEME) ; `plugins.updater` : endpoint GitHub + `pubkey` → supprimer ou remplacer |
| 1.2 | `desktop/tauri.dev.conf.json` | `app.zephium.dev` → `app.<nom>.dev` ; « Zephyium Dev »→« <Nom> Dev » (build.rs l'exige en debug) |
| 1.3 | `desktop/build.rs` | `LINUX_APP_ID`, `DEVELOPMENT_IDENTIFIER`, les 4 identités QA (`app.zephium.protection-qa`, `files-integration-qa`, `work-integration`, `resources-qa`, `webext-qa`, work-probes), `ZEPHIUM_BUILD_REVISION` → renommer ; validations ligne-par-ligne de `linux/*.desktop.hbs` à synchroniser |
| 1.4 | `desktop/tauri.linux.conf.json` + `desktop/linux/zephium.desktop.hbs` | productName **doit rester égal** à LINUX_APP_ID ; `Name=`, `StartupWMClass=` |
| 1.5 | `desktop/tauri.windows.conf.json` | rien de marque si NSIS hérite du produit ; vérifier `installerHooks` |
| 1.6 | `desktop/windows/installer-hooks.nsh` | désinstallation : `StartMenuInternet\<Nom>`, PROG_ID, `RegisteredApplications` |
| 1.7 | `desktop/src/default_browser/windows.rs` | `CLIENT = "Zephium"` → notre nom ; `ZephiumURL` ; « Zephium Web Page » ; clés registre |
| 1.8 | `desktop/Info.plist` | `CFBundleName/DisplayName`, descriptions d'usage (textes libres) ; identifiant bundle vient de Tauri |
| 1.9 | `desktop/Entitlements.plist` | rien de marque (caméra/mic/location) — vérifier seulement |
| 1.10 | `desktop/tauri.files-qa*`, `protection-qa`, `webext-qa`, `work-integration`, `work-navigation-probe`, `work-rendering-probe`, `performance.windows` | identifiants QA (`app.zephium.*`) — même renommage que build.rs |
| 1.11 | `desktop/src/lib.rs` | message Linux (« Zephium isn't available… » + zephium.app), log `zephium {} starting`, constantes `EVENT_*` (`zephium:items`, `zephium:tab`, … ~20 événements) — ⚠️ miroir exact requis dans `frame/src/shared/ipc/native-events.ts` |

## 3. Vague 2 — Interface visible (le plus gros volume)

### 3.1 Textes i18n (2 082 occurrences)
- `frame/messages/en.json` d'abord (source de vérité), puis les **13** locales : fr, de, es, it,
  ja, ko, pt-BR, ru, tr, uk, zh-CN, zh-TW.
- Clés principales touchées : `settings_about` (« About Zephium »), `account_welcome_*`
  (« Sign in to Zephium »), `panel_ask_zephium`, `assist_placeholder` (« Ask Zephium… »),
  `tool_zephium` (« Zephium AI »), `session_set_aside_detail`, `assist_fault_*`/`assist_refusal_*`,
  `menu_*`, `update_*`, onboarding.
- Stratégie : `grep -c "Zephium" frame/messages/en.json` = 173 avant ; objectif 0 (sauf mention
  volontaire « based on Zephium » dans About si on la garde).
- Recompiler : `pnpm --dir frame run i18n` (paraglide → `frame/src/shared/i18n/`, généré).
- ⚠️ ~80 fichiers de tests (`*.test.ts`, `*.component.test.ts`) figent ces chaînes → ils
  échoueront ; mettre à jour les assertions avec le nouveau nom.

### 3.2 Chaînes Rust visibles (150 occurrences dans 91 fichiers)
- `desktop/src/help.rs` : liens `zephium.app/docs`, `/changelog`, `github.com/zephium-browser`.
- `desktop/src/updates.rs` : URL changelog exemple.
- `desktop/src/account.rs` : `https://staging-api.zephium.app` (défaut → notre API ou masquer).
- `desktop/src/media.rs` : SCHEME `zephium-media` (si renommé, sync CSP 1.1).
- Parcours `desktop/src/**` : `grep -rn "Zephium" desktop/src --include="*.rs" | grep -v test`
  pour la liste exhaustive ; la plupart sont des textes de menus/erreurs/About.
- ⚠️ Ne PAS renommer en phase 1 : noms de crates, `zephium_desktop_lib`, chemins internes.

### 3.3 Icônes et visuel
| Emplacement | Remplacer par |
|---|---|
| `desktop/icons/` : `icon.ico`, `icon.icns`, `icon.png`, `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `Square*Logo`, `StoreLogo`, sets Android/iOS | Générés depuis notre logo (icns/ico multi-résolutions) |
| `desktop/installer/` : `dmg-background.jpg`, `nsis-header.bmp`, `nsis-sidebar.bmp` | Art installeur à nous (⚠️ dimensions identiques : DMG fond, NSIS header 164×314 / sidebar 49×164 selon config — vérifier les dims exactes avant génération) |
| `frame/public/` : `zephium-icon.png`, `zephium-icon@2x.png`, `zephium-text.svg`, `zephium-wordmark.svg` | Mêmes noms de fichiers (simple) ou renommer + maj `frame/src/shared/brand/BrandMark` |
| `assets/brand/zephium-logo.png` | Notre logo (garder le chemin ou renommer + maj références) |
| `.github/assets/logo.png` + 7 captures `.webp` (browse-dark/light, work, ask, notes, tasks, time) | Notre logo ; les captures → à refaire une fois le build tourné (placeholder en attendant) |

### 3.4 Sky /sons (optionnel, identité visuelle forte)
- `assets/sky/day-source.png`, `night-source.png` (fond du nouvel onglet) + `frame/src/shared/sky/`
  et `scripts/bake-sky.mjs` : à notre image ou on garde (pas de marque dessus).
- `assets/sounds/intro.m4a/.wav` : son d'intro à remplacer si on veut.

## 4. Vague 3 — Docs, dépôt, CI

| # | Cible | Action |
|---|---|---|
| 4.1 | `README.md` | Réécriture complète : nom, badges (release → notre repo), section « basé sur Zephium » (MPL-2.0), build from source |
| 4.2 | `docs/readme/README.*.md` (13 traductions) | **Supprimer** (hotspot : 553 occurrences, URLs Discord/X/YouTube/@CryntaDev). On réécrira EN+FR plus tard. |
| 4.3 | `docs/*.md` (38 fichiers, 553 occ.) | Passe mécanique ; les docs d'architecture/sécurité citent le nom — remplacer par notre nom, garder « fork de Zephium » dans le README/About |
| 4.4 | `.github/workflows/release.yml` + `publish-stable.yml` | **Neutraliser** : artefacts `Zephium-*.dmg/.exe`, slug SignPath `zephium`, secrets Apple/minisign (on ne les a pas). Option : garder le build NSIS non signé en artefact CI. |
| 4.5 | `.github/workflows/ci.yml`, `nightly.yml`, `components.yml`, `codeql.yml` | Noms d'artefacts et titres — passe simple ; la CI de test doit rester verte |
| 4.6 | `.github/RELEASE.md`, `REPOSITORY.md`, templates issues/PR | Mentions marque |
| 4.7 | `CODEOWNERS`, `.coderabbit.yaml`, `SECURITY.md` | Liens/mentions (SECURITY.md : notre email de contact) |

## 5. Phase 2 — Interne (PLUS TARD, optionnel, gros effort)

Renommer : 28 crates `zephium-*` (~850 fichiers affectés), préfixe d'événements `zephium:*`,
schéma `zephium-media`, workspace Cargo (`workspace.dependencies` + `[patch.crates-io]`),
`scripts/`, `eval/`, `xtask/`. Chacun verrouillé par `build.rs`/CI. **Zéro impact utilisateur** —
à ne faire que si on veut un namespace 100 % propre. Les identifiants de données
(`app.zephium` en répertoire %APPDATA%) changent en Vague 1 → migration des données locales :
soit on assume un profil vierge (simple, recommandé pour une première version), soit on écrit une
migration de répertoire.

## 6. NE JAMAIS TOUCHER (légal)

- `LICENSE` (MPL-2.0) et les en-têtes de copyright du code source.
- `assets/blocker-seed/v1/NOTICE` + `LICENSE-CC-BY-SA-3.0.txt` — attribution obligatoire
  (EasyList/EasyPrivacy) ; la déclaration `MPL-2.0 AND CC-BY-SA-3.0` dans `tauri.conf.json`.
- `desktop/licenses/` (notices tierces embarquées).
- `vendor/` (6 forks de sécurité verrouillés par hashes), `patches/braces@3.0.3.patch`,
  `rust-toolchain.toml`, `Cargo.lock` (sauf si une vague l'impose).

## 7. Ordre d'exécution et vérification à chaque étape

```
0. Décisions (nom, logo, updater OFF, AI masquée, release neutralisée)
1. Assets de marque générés (icônes + wordmark + art installeur)
2. Vague 1 (configs + build.rs en un seul commit)  → cargo check -p zephium-desktop
3. Vague 2.1 i18n EN → pnpm --dir frame run i18n → pnpm --dir frame check
   2.2 Rust strings → cargo clippy --workspace
   2.3 icônes/art  → commit séparé
4. Vague 3 docs/CI                                  → commits séparés
5. Gates complets :
   cargo fmt --all --check
   cargo clippy --workspace --all-targets --locked -- -D warnings
   cargo test -p zephium-desktop export_typescript_bindings   # bindings régénérés
   pnpm --dir frame check && pnpm --dir frame build
6. Build fumée : pnpm dev (l'app démarre, omnibox, tabs, settings/About)
7. Filet REA : inspecter artefacts (exe, ressources, blocs version, NSIS)
   + grep binaire : zéro « Zephium » ; certifier
8. Commit/push `perso` ; MAJ CLAUDE.md au nom final
```

## 8. Risques spécifiques (à relire avant chaque vague)

1. **Updater zombie** — couper en Vague 1, pas à la fin.
2. **build.rs validation** — identifiants et validateurs dans le même commit, sinon le build
   échoue avec une erreur de validation d'identité.
3. **Événements `zephium:*`** — émetteur Rust ↔ auditeur TS ; si on les renomme, les DEUX côtés
   dans le même commit (sinon UI morte au démarrage). En phase 1 on peut les LAISSER tels quels
   (invisibles à l'utilisateur).
4. **Tests frontend** — ~80 fichiers figent les chaînes de marque ; les passer en même temps
   que les locales.
5. **Données locales** — changer `identifier` crée un nouveau répertoire de données
   (`%APPDATA%/app.zephium` → nouveau) : profil vierge, c'est voulu pour notre version.
6. **Bindings générés** — ne jamais éditer `frame/src/shared/ipc/bindings.ts` à la main ;
   le renommage de types Rust le régénère via `cargo test -p zephium-desktop export_typescript_bindings`.
