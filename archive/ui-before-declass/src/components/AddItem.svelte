<script lang="ts" module>
  // Whether what can be added is what was searched for
  export const matches = (text: string, search: string) =>
    text.toLowerCase().includes(search.trim().toLowerCase());
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  interface Props {
    label: string;
    text?: string;
    // One of these two
    path?: string;
    onclick?: () => void;
  }
  const { label, text, path, onclick }: Props = $props();
</script>

<svelte:element
  this={path ? 'a' : 'button'}
  class="nav-item plain add-item"
  href={path}
  type={path ? undefined : 'button'}
  {onclick}
  role={path ? 'link' : 'button'}
>
  <span>
    {label}
    {#if text}<small class="muted small">{text}</small>{/if}
  </span>
  <Icon name="plus" size={14} />
</svelte:element>

<style>
  .add-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
  }
</style>
