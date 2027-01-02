<script lang="ts">
  import AddItem from '../../components/AddItem.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { matches } from '../../data/utils.svelte.ts';
  import AddPanel from './AddPanel.svelte';

  let search = $state('');
</script>

<AddPanel title="Add a page" path="/cove/settings/pages" bind:search>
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
