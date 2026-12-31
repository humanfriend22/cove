<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import DeleteButton from '../../components/DeleteButton.svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import {
    describeUpdate,
    findInStore,
    findPlugin,
    install,
    installing,
    setEnabled,
  } from '../../data/plugins.svelte.ts';
  import { router } from '../../router.ts';

  const BACK = {
    path: '/cove/settings/plugins',
    label: 'Install a plugin',
    phoneLabel: 'Plugins',
  } as const;

  const { route }: RouteProps<'/cove/settings/plugins/:id'> = $props();
  const id = $derived(route.params.id);
  const installed = $derived(findPlugin(id));
  // Those in the store are the ones that are not installed
  const available = $derived(findInStore(id));
  const services = $derived(cove.services.filter(({ plugin }) => plugin.id === id));

  async function removePlugin(id: string) {
    await request('plugin.remove', { id });
    await router.navigate(BACK.path);
  }
</script>

{#snippet offers(title: string, labels: string[])}
  {#if labels.length}
    <div>
      <h3>{title}</h3>
      {#each labels as label}<p>{label}</p>{/each}
    </div>
  {/if}
{/snippet}

{#if installed}
  {#key id}
    <RightSidebar title={installed.label} subtitle="Version {installed.version}" back={BACK}>
      <div class="plugin-details">
        {#if !installed.isCompatible}
          <p class="box warning">
            It was made for another version of Cove, so it is stopped.
            {installed.update ? 'Update it to use it again.' : 'There is no update for it yet.'}
          </p>
        {/if}
        <p>{installed.description}</p>
        {#if installed.update}
          <button type="button" class="primary" onclick={() => install(id)} disabled={installing.has(id)}>
            {installing.has(id) ? 'Updating...' : describeUpdate(installed)}
          </button>
        {/if}
        {@render offers('Services', installed.services)}
        {@render offers('Widgets', installed.widgets)}
        {@render offers('Pages', installed.pages)}
        <div>
          <SwitchField
            label="Turned on"
            bind:checked={() => installed.isEnabled, isEnabled => void setEnabled(id, isEnabled)}
          />
          <p class="muted small">Turning it off stops its services and keeps everything.</p>
        </div>
        <DeleteButton
          what="plugin"
          action="Remove"
          name={installed.label}
          effects={services.map(({ label }) => `The service ${label} is deleted`)}
          kept="Also deletes its services. Collections, cards and pages stay."
          ondelete={() => removePlugin(id)}
        />
      </div>
    </RightSidebar>
  {/key}
{:else if available}
  <RightSidebar title={available.label} subtitle="Version {available.version}" back={BACK}>
    <div class="plugin-details">
      <p>{available.description}</p>
      {#if available.needsCove}
        <p class="box warning">It needs Cove {available.needsCove}. Update Cove first.</p>
      {:else}
        <button type="button" class="primary" onclick={() => install(id)} disabled={installing.has(id)}>
          {installing.has(id) ? 'Installing...' : 'Install'}
        </button>
      {/if}
    </div>
  </RightSidebar>
{:else if cove.plugins}
  <RightSidebar title="Plugin" back={BACK}>
    <p>This plugin is not installed.</p>
  </RightSidebar>
{/if}

<style>
  .plugin-details {
    display: flex;
    flex-direction: column;
  }
</style>
