<script lang="ts">
  import Empty from '../../components/Empty.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { setLastDocument } from '../../data/lastDocument.svelte.ts';

  setLastDocument(null);
</script>

<!-- Beside the list, so never on a phone -->
{#if cove.documents?.length}
  <Empty title="No document is open" text="Choose one from the list, or make a new one." />
{/if}
