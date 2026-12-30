<script lang="ts">
  import Icon from './Icon.svelte';

  const { icon, label }: { icon: string | null; label: string } = $props();
</script>

{#if icon}<Icon name={icon} />{:else}{Array.from(label)[0]?.toUpperCase()}{/if}
