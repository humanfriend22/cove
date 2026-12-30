<script lang="ts">
  import type { WidgetTypes } from '#protocol/browser.ts';
  import { DOCUMENT_WIDGET } from '#protocol/widgets.ts';
  import { cove, request } from '../../data/cove.svelte.ts';
  import AddItem, { matches } from '../AddItem.svelte';

  interface Props {
    onadd: (plugin: string | null, widget: WidgetTypes['widgets'][number]) => void;
    // Where the Document widget cannot be added, since a document could contain itself
    inDocument?: boolean;
  }
  const { onadd, inDocument = false }: Props = $props();

  let search = $state('');
</script>

<input type="search" aria-label="Search" placeholder="Search" bind:value={search} />
{#if cove.loaded}
  {#await request('widget.types', null) then plugins}
    {#each plugins as { id, label, widgets } (id)}
      {const found = $derived(
        widgets.filter(
          widget =>
            !(inDocument && id === null && widget.id === DOCUMENT_WIDGET) &&
            matches(`${label} ${widget.label}`, search),
        ),
      )}
      {#if found.length}
        <div class="add-group">
          <h3 class="subheading">{label}</h3>
          {#each found as widget (widget.id)}
            <AddItem label={widget.label} onclick={() => onadd(id, widget)} />
          {/each}
        </div>
      {/if}
    {:else}
      <p class="muted">No plugin with widgets is installed.</p>
    {/each}
  {:catch error}
    <p class="muted">{error.message}</p>
  {/await}
{/if}
