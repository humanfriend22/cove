<script lang="ts">
  interface Props {
    // Without one it is the first letter of the label
    name: string | null;
    label?: string | null;
    size?: number;
  }
  const { name, label, size = 18 }: Props = $props();
</script>

{#if name}
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <use href="/cove/assets/icons/{name}#icon" />
  </svg>
{:else}
  <span style="width: {size}px" aria-hidden="true">{Array.from(label ?? '')[0]?.toUpperCase() ?? '?'}</span>
{/if}

<style>
  svg,
  span {
    flex: none;
  }

  span {
    font-weight: 600;
    text-align: center;
  }
</style>
