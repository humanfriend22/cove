<!-- The grade of a class, or of each class, and then the scores -->
<script lang="ts">
  import { describeGrade, type Entry, type Grades, type SchoolClass, type Task } from '../classes.ts';
  import { describeDay } from '../due.ts';
  import { linkTo } from '../place.ts';
  import Icon from './Icon.svelte';
  import TaskRow from './TaskRow.svelte';

  interface Props {
    classes: { schoolClass: SchoolClass; grades: Grades | undefined }[];
    isAll: boolean;
    scores: Task[];
    now: Date;
    open: string | undefined;
    link: (entry: Entry) => string;
  }
  const { classes, isAll, scores, now, open, link }: Props = $props();

  const grade = $derived(describeGrade(classes[0]?.grades));
</script>

{#if isAll}
  <ul>
    {#each classes as { schoolClass, grades } (schoolClass.id)}
      <li>
        <a href={linkTo({ class: schoolClass.id, tab: 'grades' })}>
          <Icon name={schoolClass.icon} label={schoolClass.name} size={16} />
          <span class="name">{schoolClass.name}</span>
          <strong>{describeGrade(grades)}</strong>
        </a>
      </li>
    {/each}
  </ul>
{:else if grade}
  <p class="grade">{grade}</p>
{:else}
  <p class="muted">No grade</p>
{/if}

{#if scores.length}
  <h2 class="subheading">{isAll ? 'Latest scores' : 'Scores'}</h2>
  {#each scores as task (task.key)}
    <TaskRow
      {task}
      date={describeDay(task.record.due, now)}
      href={link(task)}
      isOpen={task.key === open}
      showsClass={isAll}
    />
  {/each}
{/if}

<style>
  ul {
    padding: 0.375rem 0 0;
    list-style: none;
  }

  a {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.375rem;
    padding: 0.375rem 1rem;
    color: inherit;
    text-decoration: none;
  }

  a:hover {
    background: var(--secondary);
  }

  a:focus-visible {
    outline-offset: -2px;
  }

  a > :global(:is(svg, span[aria-hidden])) {
    color: var(--muted-foreground);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--heading);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    color: var(--heading);
    font-weight: 600;
  }

  p {
    padding: 1rem 1rem 0;
  }

  .grade {
    color: var(--heading);
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 2.25rem;
  }

  h2 {
    padding: 1rem 1rem 0.375rem;
  }

  @container (width < 44rem) {
    a {
      min-height: 2.875rem;
    }
  }
</style>
