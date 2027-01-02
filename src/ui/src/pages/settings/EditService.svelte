<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import ServiceForm, { BACK } from './ServiceForm.svelte';

  const { route }: RouteProps<'/cove/settings/services/:id'> = $props();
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
        type={details.type}
        definition={details.definition}
        saved={{ id, ...details }}
        state={info?.state}
      />
    {:catch error}
      <RightSidebar title="Service" back={BACK}>
        <p>{error.message}</p>
      </RightSidebar>
    {/await}
  {/key}
{/if}
