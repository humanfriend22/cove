<script module lang="ts">
  import { service } from '@cove/sdk/builders';
  import { defineWidget, useStatus, type Props } from '@cove/sdk/client';
  import type { school } from '../school.ts';

  export const widget = defineWidget({
    label: 'Assignments',
    size: { default: ['24rem', '20rem'], min: ['14rem', '9rem'] },
    settings: {
      school: service<typeof school>('school', { label: 'School' }),
    },
  });
</script>

<script lang="ts">
  import { readSources, readTasks } from '../classes.ts';
  import Icon from '../components/Icon.svelte';
  import { byDue, countDaysUntil, describeDay, isDone, isMissing, readNow } from '../due.ts';

  const { school }: Props<typeof widget> = $props();

  const now = $derived(readNow());

  // Undefined while the service is not set up, though its type says otherwise
  const classes = $derived(school.data.classes?.filter(({ disabled }) => !disabled));
  const tasks = $derived(
    readTasks(classes ?? [], readSources(school))
      .filter(({ record }) => !isDone(record))
      .sort((a, b) => Number(isMissing(b.record)) - Number(isMissing(a.record)) || byDue(a, b)),
  );
  const missing = $derived(tasks.filter(({ record }) => isMissing(record)).length);

  useStatus(() => missing > 0 && { text: `${missing} missing`, level: 'error' });
</script>

{#if tasks.length}
  <ul>
    {#each tasks as { key, title, record, schoolClass, sourceName, canBeTicked } (key)}
      <li>
        <input
          type="checkbox"
          title={canBeTicked ? 'Mark as done' : `${sourceName} has no field for Done`}
          aria-label="Done: {title}"
          disabled={!canBeTicked}
          onchange={() => (record.done = true)}
        />
        <span class="name">{title}</span>
        {#if isMissing(record)}
          <span class="small error">Missing</span>
        {:else if record.due !== null}
          <span class={['small', countDaysUntil(record.due, now) === 0 ? 'warning' : 'muted']}>
            {describeDay(record.due, now)}
          </span>
        {/if}
        <span class="class muted" title={schoolClass.name}>
          <Icon name={schoolClass.icon} label={schoolClass.name} size={16} />
        </span>
      </li>
    {/each}
  </ul>
{:else}
  <p class="muted">{classes ? 'Nothing to do' : 'School is not set up yet'}</p>
{/if}

<style>
  ul {
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    height: var(--row);
    padding-inline: var(--inset);
    white-space: nowrap;
    scroll-snap-align: start;
  }

  input {
    flex: none;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--heading);
    font-weight: 500;
    text-overflow: ellipsis;
  }

  .class {
    display: flex;
  }

  p {
    padding-inline: var(--inset);
  }

  /* So that there is more room for the name */
  @container (width < 18rem) {
    .class {
      display: none;
    }
  }
</style>
