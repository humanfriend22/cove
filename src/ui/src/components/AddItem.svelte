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
  class="item"
  href={path}
  type={path ? undefined : 'button'}
  {onclick}
  role={path ? 'link' : 'button'}
>
  <span>
    {label}
    {#if text}<small>{text}</small>{/if}
  </span>
  <Icon name="plus" size={14} />
</svelte:element>

<style>
  @layer cove {
    .item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: auto;
      min-height: 2.25rem;
      padding: 0.25rem 0.75rem;
      border: 0;
      border-radius: var(--radius);
      color: var(--heading);
      text-align: start;
      text-decoration: none;
    }

    .item:hover {
      background: var(--secondary);
      color: var(--primary);
    }

    small {
      display: block;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    @media (max-width: 48rem) {
      .item {
        min-height: 2.75rem;
      }
    }
  }
</style>
