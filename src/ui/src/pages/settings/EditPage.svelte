<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import PageForm, { BACK } from './PageForm.svelte';

  const { route }: RouteProps<'/cove/settings/pages/:id'> = $props();
  const id = $derived(route.params.id);
  const page = $derived(cove.pages.find(page => page.id === id));

  // Not read from the page below, or the form would start again whenever the list of pages changes
  const plugin = $derived(page?.plugin ?? null);
  const type = $derived(page?.type ?? null);

  // Undefined when its plugin is off or not installed
  async function findDefinition(plugin: string, type: string | null) {
    const plugins = await request('page.types', null);
    return plugins.find(({ id }) => id === plugin)?.pages.find(({ id }) => id === type);
  }
</script>

{#if page}
  {#key id}
    {#if plugin === null}
      <PageForm saved={page} />
    {:else}
      {#await findDefinition(plugin, type) then definition}
        <PageForm saved={page} {plugin} {type} {definition} />
      {:catch error}
        <RightSidebar title={page.label} back={BACK}>
          <p>{error.message}</p>
        </RightSidebar>
      {/await}
    {/if}
  {/key}
{:else if cove.loaded}
  <RightSidebar title="Page" back={BACK}>
    <p>This page does not exist any more.</p>
  </RightSidebar>
{/if}
