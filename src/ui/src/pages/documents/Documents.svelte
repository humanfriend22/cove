<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import DocumentList from '../../components/documents/DocumentList.svelte';
  import { follow } from '../../data/cove.svelte.ts';

  const { children, route }: LayoutProps = $props();

  $effect(() => follow({ topic: 'documents' }));

  const current = $derived(route.pathname.split('/')[2]);
</script>

<!-- On a phone the list and a document are each a page of their own -->
<div class={['documents', { open: current }]}>
  <nav aria-label="Documents"><DocumentList {current} /></nav>
  <div class="content">{@render children()}</div>
</div>

<style>
  .documents {
    display: flex;
    height: calc(100dvh - var(--bar-height));
  }

  nav {
    flex: none;
    display: flex;
    flex-direction: column;
    width: 17rem;
    min-height: 0;
  }

  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  @media (max-width: 48rem) {
    nav {
      flex: 1;
      width: auto;
      min-width: 0;
    }

    .open nav,
    .documents:not(.open) .content {
      display: none;
    }
  }
</style>
