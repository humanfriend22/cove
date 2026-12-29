<script lang="ts">
  // Name is a Lucide icon, and size is in pixels
  const { name, size = 18 }: { name: string; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
  <use href="/assets/icons/{name}#icon" />
</svg>
