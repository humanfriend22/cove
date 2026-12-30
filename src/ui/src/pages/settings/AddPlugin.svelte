<script lang="ts">
  import { cove, request } from '../../data/cove.svelte.ts';
  import { Task } from '../../data/task.svelte.ts';
  import AddItem, { matches } from '../../components/AddItem.svelte';
  import AddPanel from './AddPanel.svelte';

  let search = $state('');
  const available = $derived(cove.plugins?.available ?? []);
  const found = $derived(
    available.filter(({ label, description }) => matches(`${label} ${description}`, search)),
  );

  const task = new Task();
  const check = () => task.run(() => request('plugin.check', null));
  $effect(() => {
    if (cove.connected) void check();
  });
</script>

{#snippet header()}
  <input type="search" aria-label="Search" placeholder="Search" bind:value={search} />
{/snippet}

<AddPanel title="Install a plugin" path="/settings/plugins" {header}>
  {#if cove.plugins?.problem}
    <p>{cove.plugins.problem}</p>
    <div class="try-again">
      <button type="button" onclick={check} disabled={task.isBusy}>Try again</button>
    </div>
  {/if}
  {#if found.length}
    <h3 class="subheading">Available</h3>
    {#each found as { id, label, description, needsCove } (id)}
      <AddItem
        path="/settings/plugins/new/{id}"
        {label}
        text={needsCove ? `Needs Cove ${needsCove}` : description}
      />
    {/each}
  {:else if available.length}
    <p>No plugin has this in its name.</p>
  {:else if cove.plugins && !cove.plugins.problem && !task.isBusy}
    <p>There are no other plugins to install.</p>
  {/if}
</AddPanel>

<style>
  input {
    width: 100%;
  }
</style>
