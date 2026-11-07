<script module lang="ts">
  /** Whether a name is Clerkoranav itself, which has no site mark to borrow. */
  export const isClerkoranav = (name: string) => /^clerkoranav\b/iu.test(name.trim());
</script>

<script lang="ts">
  import ClerkoranavTile from "$shared/ui/ClerkoranavTile";

  let { size = 16 }: { size?: number } = $props();
</script>

<ClerkoranavTile {size} />
