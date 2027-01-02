<script lang="ts">
  import { cove, request } from '../../data/cove.svelte.ts';
  import { matches } from '../../data/utils.svelte.ts';
  import AddItem from '../../components/AddItem.svelte';
  import AddPanel from './AddPanel.svelte';

  let search = $state('');
</script>

<AddPanel title="Add a service" path="/cove/settings/services" bind:search>
  {#if cove.loaded}
    {#await request('service.types', null) then plugins}
      {#each plugins as { id, label, services } (id)}
        {const found = $derived(services.filter(service => matches(`${label} ${service.label}`, search)))}
        {#if found.length}
          <h3 class="subheading">{label}</h3>
          {#each found as service (service.id)}
            <AddItem path="/cove/settings/services/new/{id}/{service.id}" label={service.label} />
          {/each}
        {/if}
      {:else}
        <p>No plugin with services is installed.</p>
      {/each}
    {:catch error}
      <p>{error.message}</p>
    {/await}
  {/if}
</AddPanel>
