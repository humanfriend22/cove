<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import type { PluginInfo } from '#protocol/browser.ts';
  import Empty from '../../components/Empty.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { describeUpdate, install, installing, listUpdates } from '../../data/plugins.svelte.ts';
  import { countOf } from '../../data/utils.svelte.ts';
  import ListAndPanel from './ListAndPanel.svelte';

  const { children, route }: LayoutProps = $props();

  const PATH = '/cove/settings/plugins';
  const plugins = $derived(cove.plugins?.installed ?? []);
  const updates = $derived(listUpdates());

  function describeServices({ id, isEnabled, isCompatible }: PluginInfo) {
    const count = cove.services.filter(({ plugin }) => plugin.id === id).length;
    const services = countOf(count, 'service');
    if (!isEnabled) return `${services}, turned off`;
    return isCompatible ? services : `${services}, stopped until it is updated`;
  }

  async function updateAll() {
    for (const { id } of updates) await install(id);
  }
</script>

{#snippet list()}
  {#if plugins.length}
    {#if updates.length > 1}
      <div class="update-all">
        <button type="button" onclick={updateAll} disabled={installing.size > 0}>Update all</button>
      </div>
    {/if}
    <ul class="list">
      {#each plugins as plugin (plugin.id)}
        {const { id, label, version, update } = $derived(plugin)}
        <li class="plugin-row">
          <a href="{PATH}/{id}" aria-current={route.pathname === `${PATH}/${id}` ? 'page' : undefined}>
            <span>
              <strong>{label}</strong>
              <small>{describeServices(plugin)}</small>
            </span>
          </a>
          {#if update}
            <button type="button" onclick={() => install(id)} disabled={installing.has(id)}>
              {installing.has(id) ? 'Updating...' : describeUpdate(plugin)}
            </button>
          {/if}
          <span class="muted small">{version}</span>
        </li>
      {/each}
    </ul>
  {:else if cove.plugins}
    <Empty
      title="Cove has no plugins yet"
      text="A plugin brings widgets, and services that connect Cove to something."
    />
  {/if}
{/snippet}

<ListAndPanel path={PATH} pathname={route.pathname} add="Install a plugin" {list} {children} />

<style>
  .list {
    flex: none;
    overflow: hidden;
  }

  .update-all {
    flex: none;
    display: flex;
    justify-content: flex-end;
  }

  .plugin-row {
    display: flex;
    align-items: center;
  }

  a {
    flex: 1;
    min-width: 0;
  }

  .plugin-row > span {
    flex: none;
  }
</style>
