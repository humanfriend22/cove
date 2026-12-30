<script lang="ts">
  import { Tabs } from 'bits-ui';
  import Icon from '../Icon.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { closeTab, openTab, pruneTabs } from '../../data/tabs.ts';
  import { router } from '../../router.ts';

  interface Props {
    // The open document
    current: string | undefined;
  }
  const { current }: Props = $props();

  const STORAGE_KEY = 'document-tabs';
  let tabs = $state<string[]>(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
  $effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs)));

  const titles = $derived(new Map(cove.documents?.map(({ id, title }) => [id, title])));
  const shown = $derived(tabs.filter(id => titles.has(id)));

  $effect(() => {
    // Not before the list has arrived, or every tab would be lost
    if (!cove.documents) return;
    let next = pruneTabs(tabs, [...titles.keys()]);
    if (current && titles.has(current)) next = openTab(next, current);
    if (next.join() !== tabs.join()) tabs = next;
  });

  const open = (id: string) => router.navigate('/documents/:id', { params: { id } });

  async function close(id: string) {
    const { tabs: rest, next } = closeTab(tabs, id);
    // The address first, or the effect would open the tab again
    if (id === current) await (next ? open(next) : router.navigate('/documents'));
    tabs = rest;
  }
</script>

{#if shown.length}
  <Tabs.Root bind:value={() => current ?? '', open} activationMode="manual">
    <Tabs.List class="tab-bar">
      {#each shown as id (id)}
        <div class={['tab', { active: id === current }]}>
          <Tabs.Trigger value={id}>{titles.get(id)}</Tabs.Trigger>
          <button type="button" aria-label="Close {titles.get(id)}" onclick={() => close(id)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      {/each}
    </Tabs.List>
  </Tabs.Root>
{/if}

<style>
  :global(.tab-bar) {
    flex: none;
    display: flex;
    overflow-x: auto;
  }

  .tab {
    flex: none;
    display: flex;
    align-items: center;
    max-width: 14rem;
  }

  .tab :global([data-tabs-trigger]) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tab button {
    flex: none;
    display: grid;
    place-items: center;
  }
</style>
