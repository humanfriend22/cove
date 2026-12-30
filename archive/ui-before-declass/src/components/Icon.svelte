<script lang="ts">
  interface Props {
    name: string | null;
    label?: string;
    size?: number;
  }
  const { name, label = '', size = 18 }: Props = $props();
</script>

{#if name}
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <use href="/assets/icons/{name}#icon" />
  </svg>
{:else}
  {Array.from(label)[0]?.toUpperCase()}
{/if}
