<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import DocumentView from '../../components/documents/DocumentView.svelte';
  import Empty from '../../components/Empty.svelte';
  import { cove } from '../../data/cove.svelte.ts';

  // Without an id on /documents
  const { route }: RouteProps<'/documents/:id'> = $props();
  const id = $derived(route.params.id);
  const info = $derived(cove.documents?.find(document => document.id === id));
</script>

{#if info}
  {#key info.id}
    <DocumentView {info} startEditing={'edit' in route.search} />
  {/key}
{:else if cove.documents}
  <Empty
    title={id ? 'This document does not exist any more' : 'No document is open'}
    text="Choose one from the list, or make a new one."
  />
{/if}
