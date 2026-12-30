<script lang="ts">
  import { cove, request } from '../../data/connection.svelte.ts';
  import AddItem, { matches } from '../../components/AddItem.svelte';
  import AddPanel from './AddPanel.svelte';

  let search = $state('');
</script>

{#snippet header()}
  <input
    class="search"
    type="search"
    aria-label="Search"
    placeholder="Search"
    bind:value={search}
  />
{/snippet}

<AddPanel title="Add a service" path="/settings/services" {header}>
  {#if cove.loaded}
    {#await request('service.types', null) then plugins}
      {#each plugins as { id, label, services } (id)}
        {const found = $derived(
          services.filter(service => matches(`${label} ${service.label}`, search)),
        )}
        {#if found.length}
          <h3 class="subheading">{label}</h3>
          {#each found as service (service.id)}
            <AddItem path="/settings/services/new/{id}/{service.id}" label={service.label} />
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

<style>
  input {
    width: 100%;
  }
</style>
