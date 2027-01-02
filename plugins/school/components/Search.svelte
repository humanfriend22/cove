<script lang="ts">
  import type { Entry, Item, Task } from '../classes.ts';
  import { describeDay } from '../due.ts';
  import ItemRow from './ItemRow.svelte';
  import TaskRow from './TaskRow.svelte';

  interface Props {
    found: { tasks: Task[]; items: Item[] };
    now: Date;
    open: string | undefined;
    showsClass: boolean;
    link: (entry: Entry) => string;
    ontick: (task: Task) => void;
  }
  const { found, now, open, showsClass, link, ontick }: Props = $props();
</script>

{#if found.tasks.length}
  <h2 class="subheading">In assignments</h2>
  {#each found.tasks as task (task.key)}
    <TaskRow
      {task}
      date={describeDay(task.record.due, now)}
      href={link(task)}
      isOpen={task.key === open}
      {showsClass}
      {ontick}
    />
  {/each}
{/if}
{#if found.items.length}
  <h2 class="subheading">In modules</h2>
  {#each found.items as item (item.key)}
    <ItemRow {item} {now} href={link(item)} isOpen={item.key === open} {showsClass} />
  {/each}
{/if}
{#if !found.tasks.length && !found.items.length}
  <p class="muted">Nothing has that name</p>
{/if}

<style>
  h2 {
    padding: 1rem 1rem 0.375rem;
  }

  p {
    padding: 1rem;
  }
</style>
