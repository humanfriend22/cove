<!-- A column per day, with everything in order -->
<script lang="ts">
  import { describeDay, describeWeekday, numberOf, type Day } from '../days.ts';
  import { describe, listOn, type CalendarItem } from '../items.ts';
  import type { Long } from '../shapes.ts';
  import Name from './Name.svelte';

  interface Props {
    days: readonly Day[];
    items: readonly CalendarItem[];
    today: Day;
    long?: Long;
    // Only on the page, where days and items open on the right
    chosen?: Day;
    link?: (day: Day, item?: CalendarItem) => string;
  }
  const { days, items, today, long, chosen, link }: Props = $props();
</script>

<div class="week" style:--count={days.length}>
  {#each days as day (day)}
    <div class={['day', { isChosen: day === chosen }]}>
      <svelte:element
        this={link ? 'a' : 'div'}
        class={['head small', { isToday: day === today }]}
        href={link?.(day)}
        aria-label={link && describeDay(day)}
        aria-current={day === chosen ? 'true' : undefined}
      >
        <span>{day === today ? 'Today' : describeWeekday(day)}</span>
        <span>{numberOf(day)}</span>
      </svelte:element>
      {#each listOn(items, day, long) as item (item.key)}
        <svelte:element this={link ? 'a' : 'div'} class={['item', { isEvent: !item.isTask }]} href={link?.(day, item)}>
          <Name {item} />
          <span class="small muted">{describe(item)}</span>
        </svelte:element>
      {/each}
    </div>
  {/each}
</div>

<style>
  .week {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
    min-height: 0;
  }

  .day {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    padding: 0.75rem 0.5rem;
    overflow-y: auto;
  }

  .day + .day {
    border-left: 1px solid var(--border);
  }

  .day.isChosen {
    background: var(--card);
  }

  .head {
    flex: none;
    display: flex;
    justify-content: space-between;
    padding: 0.125rem 0.375rem 0.5rem;
    color: inherit;
    font-weight: 500;
    text-decoration: none;
  }

  a.head:hover,
  .head.isToday {
    color: var(--primary);
  }

  .item {
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 0.375rem;
    border-radius: var(--radius);
    overflow-wrap: anywhere;
    text-decoration: none;
  }

  .item.isEvent {
    padding-left: 0.625rem;
    border-left: 2px solid var(--primary);
    border-radius: 0;
  }

  a.item:hover {
    background: var(--secondary);
  }

  a:focus-visible {
    outline-offset: -2px;
  }
</style>
