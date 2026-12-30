<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import DocumentBar from '../../components/documents/DocumentBar.svelte';
  import DocumentView from '../../components/documents/DocumentView.svelte';
  import Empty from '../../components/Empty.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { setLastDocument } from '../../data/lastDocument.svelte.ts';

  const { route }: RouteProps<'/documents/:id'> = $props();
  const id = $derived(route.params.id);
  const info = $derived(cove.documents?.find(document => document.id === id));

  $effect(() => {
    if (cove.documents) setLastDocument(info?.id ?? null);
  });
</script>

<DocumentBar current={id} />
{#if info}
  {#key info.id}
    <DocumentView {info} startEditing={'edit' in route.search} />
  {/key}
{:else if cove.documents}
  <Empty
    title="This document does not exist any more"
    action={{ label: 'All documents', path: '/documents' }}
  />
{/if}
