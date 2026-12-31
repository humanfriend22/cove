<script lang="ts">
  import AddItem, { matches } from '../../components/AddItem.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import AddPanel from './AddPanel.svelte';

  let search = $state('');
</script>

{#snippet header()}
  <input type="search" aria-label="Search" placeholder="Search" bind:value={search} />
{/snippet}

<AddPanel title="Add a page" path="/cove/settings/pages" {header}>
  {#if matches('Your own Dashboard', search)}
    <h3 class="subheading">Your own</h3>
    <AddItem path="/cove/settings/pages/new/dashboard" label="Dashboard" text="A grid of cards" />
  {/if}
  {#if cove.loaded}
    {#await request('page.types', null) then plugins}
      {#each plugins as { id, label, pages } (id)}
        {const found = $derived(pages.filter(page => matches(`${label} ${page.label}`, search)))}
        {#if found.length}
          <h3 class="subheading">{label}</h3>
          {#each found as page (page.id)}
            <AddItem path="/cove/settings/pages/new/{id}/{page.id}" label={page.label} text={page.description} />
          {/each}
        {/if}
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
