<script lang="ts">
  const { name, size = 16 }: { name: string; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
  <use href="/cove/assets/icons/{name}#icon" />
</svg>

<style>
  svg {
    flex: none;
  }
</style>
