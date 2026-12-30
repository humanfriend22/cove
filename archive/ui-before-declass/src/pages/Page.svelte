<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import { cove } from '../data/connection.svelte.ts';
  import Dashboard from '../components/dashboard/Dashboard.svelte';
  import NotFound from './NotFound.svelte';

  const { route }: RouteProps<'/:page'> = $props();
  const page = $derived(cove.pages.find(({ path }) => path === route.pathname));
</script>

{#if page}
  {#key page.id}
    <Dashboard page={page.id} path={page.path} isEditing={'edit' in route.search} />
  {/key}
{:else if cove.loaded}
  <NotFound {route} />
{/if}
