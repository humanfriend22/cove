<!-- A heading that shows and hides what is below it -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    label: string | null;
    isOpen: boolean;
    ontoggle: () => void;
    note?: Snippet;
    children: Snippet;
  }
  const { label, isOpen, ontoggle, note, children }: Props = $props();
</script>

<section>
  <button type="button" aria-expanded={isOpen} onclick={ontoggle}>
    <Icon name="chevron-right" size={16} />
    <strong>{label}</strong>
    {@render note?.()}
  </button>
  {#if isOpen}{@render children()}{/if}
</section>

<style>
  /* Stays at the top while what is below it scrolls */
  button {
    position: sticky;
    top: 0;
    z-index: 1;
    justify-content: flex-start;
    width: 100%;
    height: 2.75rem;
    padding: 0 1rem 0 0.75rem;
    border: 0;
    border-radius: 0;
    background: var(--background);
  }

  button:hover {
    background: var(--secondary);
    color: inherit;
  }

  button:focus-visible {
    outline-offset: -2px;
  }

  button > :global(svg) {
    color: var(--muted-foreground);
    transition: rotate 120ms;
  }

  button[aria-expanded='true'] > :global(svg) {
    rotate: 90deg;
  }

  strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--heading);
    font-weight: 600;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
