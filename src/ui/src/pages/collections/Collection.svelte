<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import CollectionTable from '../../components/CollectionTable.svelte';
  import Empty from '../../components/Empty.svelte';
  import FieldsDrawer from '../../components/FieldsDrawer.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { resetScreen, screen } from '../../data/collectionScreen.svelte.ts';
  import { router } from '../../router.ts';

  // Without an id on /cove/collections
  const { route }: RouteProps<'/cove/collections/:id'> = $props();
  const id = $derived(route.params.id);
  const collection = $derived(cove.collections?.find(collection => collection.id === id));

  // Each collection starts with everything closed
  $effect(() => {
    void id;
    resetScreen();
  });

  $effect(() => {
    const first = cove.collections?.[0];
    if (id || !first) return;
    // Replaced, or Back would lead here and forward again
    void router.navigate('/cove/collections/:id', { params: { id: first.id }, replace: true });
  });
</script>

{#if collection}
  {#key collection.id}
    <div class="table-wrap"><CollectionTable {collection} /></div>
    {#if screen.editingFields}
      <FieldsDrawer {collection} />
    {/if}
  {/key}
{:else if cove.collections && id}
  <Empty title="This collection does not exist any more" />
{:else if cove.collections && !cove.collections.length}
  <Empty title="Cove has no collections yet" text="A collection holds records, such as books." />
{/if}

<style>
  .table-wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    /* Or it grows with the table, which then never scrolls and loads every record */
    min-height: 0;
  }
</style>
