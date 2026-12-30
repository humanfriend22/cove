<script lang="ts">
  import DocumentList from '../../components/documents/DocumentList.svelte';
  import { setLastDocument } from '../../data/lastDocument.svelte.ts';

  setLastDocument(null);
</script>

<DocumentList />
