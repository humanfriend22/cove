<script lang="ts" module>
  export const BACK = {
    path: '/settings/plugins',
    label: 'Install a plugin',
    phoneLabel: 'Plugins',
  } as const;
</script>

<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import DeleteButton from '../../components/DeleteButton.svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import {
    describeUpdate,
    findPlugin,
    install,
    installing,
    setEnabled,
  } from '../../data/plugins.svelte.ts';
  import { router } from '../../router.ts';

  const { route }: RouteProps<'/settings/plugins/:id'> = $props();
  const id = $derived(route.params.id);
  const plugin = $derived(findPlugin(id));
  const services = $derived(cove.services.filter(({ plugin }) => plugin.id === id));

  async function remove(id: string) {
    await request('plugin.remove', { id });
    await router.navigate(BACK.path);
  }
</script>

{#snippet offers(title: string, labels: string[])}
  {#if labels.length}
    <div>
      <h3>{title}</h3>
      {#each labels as label (label)}<p>{label}</p>{/each}
    </div>
  {/if}
{/snippet}

{#if plugin}
  {#key id}
    <RightSidebar title={plugin.label} subtitle="Version {plugin.version}" back={BACK}>
      <div class="plugin-details">
        {#if !plugin.isCompatible}
          <p class="box warning">
            It was made for another version of Cove, so it is stopped.
            {plugin.update ? 'Update it to use it again.' : 'There is no update for it yet.'}
          </p>
        {/if}
        <p>{plugin.description}</p>
        {#if plugin.update}
          <button
            type="button"
            class="primary"
            onclick={() => install(id)}
            disabled={installing.has(id)}
          >
            {installing.has(id) ? 'Updating...' : describeUpdate(plugin)}
          </button>
        {/if}
        {@render offers('Services', plugin.services)}
        {@render offers('Widgets', plugin.widgets)}
        <div>
          <SwitchField
            label="Turned on"
            bind:checked={() => plugin.isEnabled, isEnabled => void setEnabled(id, isEnabled)}
          />
          <p class="muted small">Turning it off stops its services and keeps everything.</p>
        </div>
        <DeleteButton
          what="plugin"
          action="Remove"
          name={plugin.label}
          effects={services.map(({ label }) => `The service ${label} is deleted`)}
          kept="Also deletes its services. Collections and cards stay."
          ondelete={() => remove(id)}
        />
      </div>
    </RightSidebar>
  {/key}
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
