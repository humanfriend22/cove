<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove, request } from '../../data/connection.svelte.ts';
  import PageForm, { BACK } from './PageForm.svelte';

  const { route }: RouteProps<'/settings/pages/:id'> = $props();
  const id = $derived(route.params.id);
  const page = $derived(cove.pages.find(page => page.id === id));
</script>

{#if page}
  {#key id}
    <PageForm
      title={page.label}
      subtitle="Dashboard"
      saved={page}
      onsave={values => request('page.save', { id, ...values })}
    />
  {/key}
{:else if cove.loaded}
  <RightSidebar title="Page" back={BACK}><p>This page does not exist any more.</p></RightSidebar>
{/if}

<style>
  @layer cove {
    p {
      padding: 1rem;
    }
  }
</style>
