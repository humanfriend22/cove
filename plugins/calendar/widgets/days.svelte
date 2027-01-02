<script module lang="ts">
  import { number } from '@cove/sdk/builders';
  import { defineWidget, useStatus, type Props } from '@cove/sdk/client';
  import { showSetting } from '../shapes.ts';

  export const widget = defineWidget({
    label: 'Next days',
    size: { default: ['24rem', '20rem'], min: ['14rem', '9rem'] },
    settings: { show: showSetting, days: number({ label: 'Number of days', default: 7 }) },
  });
</script>

<script lang="ts">
  import Name from '../components/Name.svelte';
  import Tick from '../components/Tick.svelte';
  import Week from '../components/Week.svelte';
  import { describeShortDay, describeWeekday, listDays, numberOf, readToday, type Day } from '../days.ts';
  import { describeStart, listOn, readItems } from '../items.ts';

  const { show, days: wanted }: Props<typeof widget> = $props();

  const MAX_COLUMNS = 7;
  const MAX_DAYS = 366;

  const today = $derived(readToday());

  const count = $derived(Math.min(Math.max(1, Math.round(wanted)), MAX_DAYS));
  const days = $derived(listDays(today, count));
  const items = $derived(readItems(show));
  const busy = $derived(days.map(day => ({ day, found: listOn(items, day) })).filter(({ found }) => found.length));

  // A number says enough within a week
  function describeDay(day: Day) {
    if (count > MAX_COLUMNS) return day === today ? 'Today' : describeShortDay(day);
    return `${day === today ? 'Today' : describeWeekday(day)} ${numberOf(day)}`;
  }

  const canHaveColumns = $derived(count > 1 && count <= MAX_COLUMNS);

  useStatus(() => ({ text: count === 1 ? 'Today' : `${count} days` }));
</script>

<!-- The styles below show one of the two -->
{#if canHaveColumns}
  <div class="columns"><Week {days} {items} {today} /></div>
{/if}
<div class={['agenda', { canHaveColumns }]}>
  {#each busy as { day, found } (day)}
    <section>
      {#if count > 1}
        <h3 class={['small', { isToday: day === today }]}>{describeDay(day)}</h3>
      {/if}
      <ul>
        {#each found as item (item.key)}
          <li>
            {#if item.isTask}<Tick {item} />{:else}<span class="bar"></span>{/if}
            <Name {item} />
            {#if item.isMissing}
              <span class="small error">Missing</span>
            {:else}
              <span class="small muted">{describeStart(item)}</span>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {:else}
    <p class="muted">{count === 1 ? 'Nothing today' : `Nothing in the next ${count} days`}</p>
  {/each}
</div>

<style>
  .columns {
    display: none;
  }

  @container (width >= 46rem) {
    .columns {
      display: flex;
      height: 100%;
    }

    .agenda.canHaveColumns {
      display: none;
    }
  }

  section {
    display: flex;
    padding: 0.625rem var(--inset);
  }

  section + section {
    border-top: 1px solid var(--border);
  }

  h3 {
    flex: none;
    width: 5.5rem;
    color: inherit;
    font-weight: 400;
    line-height: 1.625rem;
  }

  h3.isToday {
    color: var(--primary);
  }

  ul {
    flex: 1;
    min-width: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    height: 1.625rem;
    white-space: nowrap;
  }

  li > :global(.name) {
    flex: 1;
  }

  .bar {
    flex: none;
    width: 2px;
    height: 0.875rem;
    background: var(--primary);
  }

  p {
    padding: 0.75rem var(--inset);
  }

  /* High enough to tap */
  @media (pointer: coarse) {
    h3 {
      line-height: 2.5rem;
    }

    li {
      height: 2.5rem;
    }
  }

  @container (width < 18rem) {
    h3 {
      width: 4rem;
    }
  }
</style>
