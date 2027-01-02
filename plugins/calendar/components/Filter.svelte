<!-- Turns whole collections on and off -->
<script lang="ts">
  import { Popover } from 'bits-ui';
  import type { Collection } from '../items.ts';
  import Icon from './Icon.svelte';

  interface Props {
    collections: readonly Collection[];
    off: readonly string[];
    onchange: (off: string[]) => void;
  }
  const { collections, off, onchange }: Props = $props();

  const hidden = $derived(collections.filter(({ id }) => off.includes(id)).length);

  const flip = (id: string) => onchange(off.includes(id) ? off.filter(other => other !== id) : [...off, id]);
  const hasDate = ({ fields }: Collection) => fields.includes('date') || fields.includes('day');
</script>

<Popover.Root>
  <Popover.Trigger>
    {#snippet child({ props })}
      {const label = $derived(hidden ? `What to show (${hidden} hidden)` : 'What to show')}
      <button {...props} class={{ isOn: hidden > 0 }} aria-label={label} title={label}>
        <Icon name="list-filter" />
      </button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Portal>
    <Popover.Content class="popup" align="end" sideOffset={6} style="z-index: 2">
      <div role="group" aria-label="What to show">
        {#each collections as collection (collection.id)}
          <label>
            <input type="checkbox" checked={!off.includes(collection.id)} onchange={() => flip(collection.id)} />
            <span>{collection.label}</span>
            {#if !hasDate(collection)}<span class="small muted">No date chosen</span>{/if}
          </label>
        {/each}
      </div>
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>

<style>
  button {
    width: 2.125rem;
    height: 2.125rem;
    padding: 0;
  }

  .isOn {
    color: var(--primary);
  }

  div {
    min-width: 14rem;
    max-width: 20rem;
    padding: 0.375rem;
  }

  label {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.25rem;
    padding: 0 0.625rem;
    border-radius: var(--radius);
    cursor: pointer;
  }

  label:hover {
    background: var(--secondary);
  }

  label span:first-of-type {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container (width < 44rem) {
    button {
      width: 2.75rem;
      height: 2.75rem;
      border: 0;
    }
  }
</style>
