<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { cove } from '../../data/cove.svelte.ts';
  import { findInStore, findPlugin, install, installing } from '../../data/plugins.svelte.ts';
  import { router } from '../../router.ts';
  import { BACK } from './EditPlugin.svelte';

  const { route }: RouteProps<'/settings/plugins/new/:id'> = $props();
  const id = $derived(route.params.id);
  const plugin = $derived(findInStore(id));

  const open = (id: string) =>
    router.navigate('/settings/plugins/:id', { params: { id }, replace: true });

  // It is not in the list any more once it is installed, also from another tab
  $effect(() => {
    if (findPlugin(id)) void open(id);
  });
</script>

{#if plugin}
  <RightSidebar title={plugin.label} subtitle="Version {plugin.version}" back={BACK}>
    <div class="plugin-details">
      <p>{plugin.description}</p>
      {#if plugin.needsCove}
        <p class="box warning">It needs Cove {plugin.needsCove}. Update Cove first.</p>
      {:else}
        <button
          type="button"
          class="primary"
          onclick={() => install(id)}
          disabled={installing.has(id)}
        >
          {installing.has(id) ? 'Installing...' : 'Install'}
        </button>
      {/if}
    </div>
  </RightSidebar>
{:else if cove.plugins && !findPlugin(id)}
  <RightSidebar title="Plugin" back={BACK}>
    <p>This plugin is not in the list any more.</p>
  </RightSidebar>
{/if}

<style>
  .plugin-details {
    display: flex;
    flex-direction: column;
  }
</style>
