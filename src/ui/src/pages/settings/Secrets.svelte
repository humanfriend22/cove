<script lang="ts">
  import Confirm from '../../components/Confirm.svelte';
  import Empty from '../../components/Empty.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { Task } from '../../data/utils.svelte.ts';

  const services = $derived(cove.services.filter(({ secrets }) => secrets.length));
  const task = new Task();

  // The one row that is being replaced or removed
  let open = $state<{ id: string; name: string; action: 'replace' | 'remove' }>();
  let value = $state('');

  function show(id: string, name: string, action: 'replace' | 'remove') {
    open = { id, name, action };
    value = '';
    task.error = undefined;
  }

  const close = () => (open = undefined);

  async function changeSecret(id: string, name: string, value: string | null) {
    await request('service.changeSecret', { id, name, value });
    close();
  }

  function replace(event: SubmitEvent, id: string, name: string) {
    event.preventDefault();
    void task.run(() => changeSecret(id, name, value));
  }
</script>

<div class="list-pane">
  {#each services as { id, label: service, secrets } (id)}
    <h2 class="subheading">{service}</h2>
    <ul class="list">
      {#each secrets as { name, label, isRequired } (name)}
        {const action = $derived(open?.id === id && open.name === name ? open.action : undefined)}
        <li class="secret-row">
          {#if action === 'remove'}
            <Confirm
              question="Remove {label}?"
              action="Remove"
              effects={isRequired ? [`${service} stops working until you fill it in again`] : []}
              onkeep={close}
              ondelete={() => changeSecret(id, name, null)}
            />
          {:else if action === 'replace'}
            <form onsubmit={event => replace(event, id, name)}>
              <input
                type="password"
                autocomplete="off"
                aria-label="New value for {label}"
                placeholder="New value for {label}"
                required
                bind:value
                {@attach node => node.focus()}
              />
              <button type="button" onclick={close}>Cancel</button>
              <button type="submit" class="primary" disabled={task.isBusy}>Save</button>
            </form>
            {#if task.error}<p class="error" role="alert">{task.error}</p>{/if}
          {:else}
            <div>
              <strong>{label}</strong>
              <button type="button" aria-label="Replace {label}" onclick={() => show(id, name, 'replace')}>
                Replace
              </button>
              <button type="button" aria-label="Remove {label}" onclick={() => show(id, name, 'remove')}>Remove</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    {#if cove.loaded}
      <Empty
        title="Cove has no secrets yet"
        text="A secret is a password or token that a service needs. You type it in when you add the service."
      />
    {/if}
  {/each}
</div>

<style>
  .list-pane {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }

  .list {
    flex: none;
  }

  .secret-row > div,
  form {
    display: flex;
    align-items: center;
  }

  strong,
  input {
    flex: 1;
    min-width: 0;
  }
</style>
