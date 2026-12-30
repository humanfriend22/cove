<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import { cove, request } from '../../data/connection.svelte.ts';
  import ServiceForm from './ServiceForm.svelte';
  import ServiceMessage from './ServiceMessage.svelte';

  const { route }: RouteProps<'/settings/services/new/:plugin/:type'> = $props();
  const { plugin, type } = $derived(route.params);
</script>

{#if cove.loaded}
  {#await request('service.types', null) then plugins}
    {const found = $derived(plugins.find(({ id }) => id === plugin))}
    {const definition = $derived(found?.services.find(({ id }) => id === type))}
    {#if found && definition}
      {#key definition}
        <ServiceForm
          title={definition.label}
          subtitle={found.label}
          {plugin}
          {definition}
          onsave={values => request('service.create', { plugin, type, ...values })}
        />
      {/key}
    {:else}
      <ServiceMessage text="There is no such service to add." />
    {/if}
  {:catch error}
    <ServiceMessage text={error.message} />
  {/await}
{/if}
