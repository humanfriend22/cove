<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import ServiceForm, { BACK } from './ServiceForm.svelte';

  const { route }: RouteProps<'/cove/settings/services/new/:plugin/:type'> = $props();
  const { plugin, type } = $derived(route.params);
</script>

{#snippet message(text: string)}
  <RightSidebar title="Service" back={BACK}>
    <p>{text}</p>
  </RightSidebar>
{/snippet}

{#if cove.loaded}
  {#await request('service.types', null) then plugins}
    {const found = $derived(plugins.find(({ id }) => id === plugin))}
    {const definition = $derived(found?.services.find(({ id }) => id === type))}
    {#if found && definition}
      {#key definition}
        <ServiceForm title={definition.label} subtitle={found.label} {plugin} {type} {definition} />
      {/key}
    {:else}
      {@render message('There is no such service to add.')}
    {/if}
  {:catch error}
    {@render message(error.message)}
  {/await}
{/if}
