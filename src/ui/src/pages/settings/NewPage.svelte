<script lang="ts">
  import { request } from '../../data/connection.svelte.ts';
  import PageForm from './PageForm.svelte';
</script>

<PageForm title="Dashboard" onsave={values => request('page.create', values)} />
