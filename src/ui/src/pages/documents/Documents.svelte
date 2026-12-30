<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import DocumentList from '../../components/documents/DocumentList.svelte';
  import TabBar from '../../components/documents/TabBar.svelte';
  import { follow } from '../../data/cove.svelte.ts';

  const { children, route }: LayoutProps = $props();

  $effect(() => follow({ topic: 'documents' }));

  const current = $derived(route.pathname.split('/')[2]);
</script>

<div class="documents">
  <DocumentList {current} />
  <div class="content">
    <TabBar {current} />
    {@render children()}
  </div>
</div>

<style>
  .documents {
    display: flex;
    height: calc(100dvh - var(--bar-height));
  }

  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  @media (max-width: 48rem) {
    .documents {
      flex-direction: column;
    }
  }
</style>
