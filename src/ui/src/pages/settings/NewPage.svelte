<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import PageForm, { BACK } from './PageForm.svelte';

  const { route }: RouteProps<'/cove/settings/pages/new/:plugin/:type'> = $props();
  const { plugin, type } = $derived(route.params);
</script>

{#snippet message(text: string)}
  <RightSidebar title="Page" back={BACK}>
    <p>{text}</p>
  </RightSidebar>
{/snippet}

{#if cove.loaded}
  {#await request('page.types', null) then plugins}
    {const definition = $derived(plugins.find(({ id }) => id === plugin)?.pages.find(({ id }) => id === type))}
    {#if definition}
      {#key definition}
        <PageForm {plugin} {type} {definition} />
      {/key}
    {:else}
      {@render message('There is no such page to add.')}
    {/if}
  {:catch error}
    {@render message(error.message)}
  {/await}
{/if}
