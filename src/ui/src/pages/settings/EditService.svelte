<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import { cove, request } from '../../data/cove.svelte.ts';
  import ServiceForm from './ServiceForm.svelte';
  import ServiceMessage from './ServiceMessage.svelte';

  const { route }: RouteProps<'/settings/services/:id'> = $props();
  const id = $derived(route.params.id);
  const info = $derived(cove.services.find(service => service.id === id));
</script>

{#if cove.loaded}
  {#key id}
    {#await request('service.read', { id }) then details}
      <ServiceForm
        title={info?.label ?? details.label}
        subtitle={info && `${info.plugin.label} ${info.type.label}`}
        plugin={details.plugin}
        definition={details.definition}
        saved={{ id, ...details }}
        state={info?.state}
        onsave={values =>
          request('service.save', { id, plugin: details.plugin, type: details.type, ...values })
        }
      />
    {:catch error}
      <ServiceMessage text={error.message} />
    {/await}
  {/key}
{/if}
