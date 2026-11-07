<script lang="ts">
  /** Clerkoranav's app icon itself, its own squircle and shadow included, the
   *  same in either theme. */
  let { size = 16 }: { size?: number } = $props();
</script>

<img
  class="clerkoranav-tile"
  src="/clerkoranav-icon.png"
  srcset="/clerkoranav-icon.png 128w, /clerkoranav-icon@2x.png 256w"
  sizes={`${size}px`}
  width={size}
  height={size}
  alt=""
  aria-hidden="true"
  draggable="false"
/>

<style>
  .clerkoranav-tile {
    display: inline-block;
    flex: none;
    object-fit: contain;
  }
</style>
