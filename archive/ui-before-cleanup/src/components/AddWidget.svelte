<script lang="ts">
  import type { WidgetTypes } from '#protocol/browser.ts';
  import { cove, request } from '../data/connection.svelte.ts';
  import AddItem from './AddItem.svelte';

  interface Props {
    onadd: (plugin: string, widget: WidgetTypes['widgets'][number]) => void;
  }
  const { onadd }: Props = $props();

  let search = $state('');
  const matches = (text: string) => text.toLowerCase().includes(search.trim().toLowerCase());
</script>

<input type="search" aria-label="Search" placeholder="Search" bind:value={search} />
{#if cove.loaded}
  {#await request('widget.types', null) then plugins}
    {#each plugins as { id, label, widgets } (id)}
      {const found = $derived(widgets.filter(widget => matches(`${label} ${widget.label}`)))}
      {#if found.length}
        <div>
          <h3>{label}</h3>
          {#each found as widget (widget.id)}
            <AddItem label={widget.label} onclick={() => onadd(id, widget)} />
          {/each}
        </div>
      {/if}
    {:else}
      <p>No plugin with widgets is installed.</p>
    {/each}
  {:catch error}
    <p>{error.message}</p>
  {/await}
{/if}

<style>
  @layer cove {
    div {
      margin: 0 -0.75rem;
    }

    h3 {
      margin: 0 0.75rem 0.125rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
      font-weight: 500;
    }

    p {
      color: var(--muted-foreground);
    }
  }
</style>
