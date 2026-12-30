<!-- The way back to the files, and the open documents where there is room for them -->
<script lang="ts">
  import { Tabs } from 'bits-ui';
  import Icon from '../Icon.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { closeTab, openTab, pruneTabs } from '../../data/tabs.ts';
  import { router } from '../../router.ts';

  interface Props {
    // The open document
    current: string;
  }
  const { current }: Props = $props();

  const STORAGE_KEY = 'document-tabs';
  let tabs = $state<string[]>(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
  $effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs)));

  const folder = $derived(cove.documents?.find(({ id }) => id === current)?.folder);

  const titles = $derived(new Map(cove.documents?.map(({ id, title }) => [id, title])));
  const shown = $derived(tabs.filter(id => titles.has(id)));

  $effect(() => {
    // Not before the list has arrived, or every tab would be lost
    if (!cove.documents) return;
    let next = pruneTabs(tabs, [...titles.keys()]);
    if (titles.has(current)) next = openTab(next, current);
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

<div class="document-bar">
  <a href="/documents" aria-label="All documents">
    <Icon name="arrow-left" size={16} />
    <span>{folder?.split('/').at(-1) ?? 'All documents'}</span>
  </a>
  <Tabs.Root bind:value={() => current, open} activationMode="manual">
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
</div>

<style>
  .document-bar {
    flex: none;
    display: flex;
    align-items: center;
  }

  a {
    flex: none;
    display: flex;
    align-items: center;
    max-width: 12rem;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .document-bar > :global([data-tabs-root]) {
    flex: 1;
    min-width: 0;
  }

  :global(.tab-bar) {
    display: flex;
    overflow-x: auto;
  }

  @media (max-width: 48rem) {
    .document-bar > :global([data-tabs-root]) {
      display: none;
    }

    a {
      max-width: 100%;
    }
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
