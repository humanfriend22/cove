<!-- The modules of a class. Only the one with what is open starts unfolded -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { isHeading, type Entry, type Module } from '../classes.ts';
  import { describeDay, isLocked, isNew } from '../due.ts';
  import Fold from './Fold.svelte';
  import Icon from './Icon.svelte';
  import ItemRow from './ItemRow.svelte';

  interface Props {
    modules: Module[];
    now: Date;
    open: string | undefined;
    link: (entry: Entry) => string;
  }
  const { modules, now, open, link }: Props = $props();

  const unfolded = new SvelteSet<number>();

  // Only when something else is opened, and not at each sync, or what the user folds would unfold again
  $effect.pre(() => {
    const key = open;
    untrack(() => {
      const found = modules.find(({ items }) => items.some(item => item.key === key));
      if (found) unfolded.add(found.record.id);
    });
  });

  function toggle(id: number) {
    if (!unfolded.delete(id)) unfolded.add(id);
  }
</script>

{#each modules as { record, items } (record.id)}
  {const isOpen = $derived(unfolded.has(record.id))}
  {const newCount = $derived(items.filter(item => isNew(item.record.addedAt, now)).length)}
  <Fold label={record.name} {isOpen} ontoggle={() => toggle(record.id)}>
    {#snippet note()}
      {#if newCount && !isOpen}<span class="small success">{newCount} new</span>{/if}
      {#if isLocked(record, now)}
        <span class="lock small muted">
          <Icon name="lock" size={14} />
          {describeDay(record.unlockAt, now)}
        </span>
      {/if}
    {/snippet}
    {#each items as item (item.key)}
      {const indent = $derived(item.record.indent ?? 0)}
      {#if isHeading(item)}
        <h3 class="subheading" style:padding-left="{1 + indent}rem">{item.title}</h3>
      {:else}
        <ItemRow {item} {now} {indent} href={link(item)} isOpen={item.key === open} />
      {/if}
    {:else}
      <p class="muted">Nothing in here</p>
    {/each}
  </Fold>
{/each}

<style>
  h3 {
    padding: 0.75rem 1rem 0.25rem;
  }

  p {
    padding: 0.5rem 1rem;
  }

  .lock {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }
</style>
