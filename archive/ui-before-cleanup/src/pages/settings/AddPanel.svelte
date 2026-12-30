<script lang="ts">
  import type { Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import RightSidebar from '../../components/RightSidebar.svelte';

  interface Props {
    title: string;
    // The address of the list
    path: string;
    header?: Snippet;
    children: Snippet;
  }
  const { title, path, header, children }: Props = $props();

  // Beside the list there is nothing to cancel
  const phone = new MediaQuery('max-width: 48rem');
</script>

{#snippet cancel()}
  <a href={path}>Cancel</a>
{/snippet}

<RightSidebar {title} {...header ? { header } : {}} footer={phone.current ? cancel : undefined}>
  <div>{@render children()}</div>
</RightSidebar>

<style>
  @layer cove {
    div {
      padding: 0.5rem 0.25rem;
    }

    div :global(h3) {
      margin: 0.5rem 0.75rem 0.125rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
      font-weight: 500;
    }

    div :global(p) {
      padding: 0.5rem 0.75rem;
      color: var(--muted-foreground);
    }

    a {
      display: block;
      padding: 0.4375rem;
      border: 1px solid var(--input);
      border-radius: var(--radius);
      color: inherit;
      text-align: center;
      text-decoration: none;
    }
  }
</style>
