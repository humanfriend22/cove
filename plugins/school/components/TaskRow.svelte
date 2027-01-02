<script lang="ts">
  import { describeScore, type Task } from '../classes.ts';
  import { isDone, isDoneBySource } from '../due.ts';
  import Row from './Row.svelte';

  interface Props {
    task: Task;
    date: string;
    href: string;
    isOpen: boolean;
    showsClass: boolean;
    // Without it there is a score in place of the checkbox
    ontick?: (task: Task) => void;
  }
  const { task, date, href, isOpen, showsClass, ontick }: Props = $props();

  const record = $derived(task.record);

  const title = $derived.by(() => {
    if (isDoneBySource(record)) return record.submittedAt === null ? 'Graded' : 'Turned in';
    return task.canBeTicked ? 'Mark as done' : `${task.sourceName} has no field for Done`;
  });
</script>

{#snippet checkbox()}
  {#if ontick}
    <input
      type="checkbox"
      {title}
      aria-label="Done: {task.title}"
      checked={isDone(record)}
      disabled={isDoneBySource(record) || !task.canBeTicked}
      onchange={() => ontick(task)}
    />
  {/if}
{/snippet}

<Row
  name={task.title}
  {href}
  {isOpen}
  isMuted={!!ontick && isDone(record)}
  schoolClass={showsClass ? task.schoolClass : undefined}
  before={checkbox}
>
  <span class="small muted">{date}</span>
  {#if !ontick}<span class="score">{describeScore(record)}</span>{/if}
</Row>

<style>
  input {
    flex: none;
  }

  .score {
    min-width: 3.75rem;
    color: var(--heading);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  @container (width < 44rem) {
    input {
      width: 1.25rem;
      height: 1.25rem;
    }
  }
</style>
