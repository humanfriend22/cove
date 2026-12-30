<script lang="ts">
  import Empty from '../components/Empty.svelte';
  import { cove } from '../data/connection.svelte.ts';
  import { router } from '../router.ts';

  const first = $derived(cove.pages.find(({ inSidebar }) => inSidebar) ?? cove.pages[0]);

  $effect(() => {
    if (!first) return;
    // Replaced, or Back would lead here and forward again. The search may hold ?safe-theme
    void router.navigate('/:page', {
      params: { page: first.path.slice(1) },
      search: location.search,
      replace: true,
    });
  });
</script>

{#if cove.loaded && !first}
  <Empty
    title="Cove has no pages yet"
    action={{ label: 'Add a page', path: '/settings/pages/new' }}
  />
{/if}
