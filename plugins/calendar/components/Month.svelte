<!-- A month. With enough room it has the names of what is in it, and otherwise dots -->
<script lang="ts">
  import { describeDay, describeWeekday, isSameMonth, listWeeks, numberOf, type Day } from '../days.ts';
  import { fillLines, fitLines, listOn, type CalendarItem } from '../items.ts';
  import type { Long } from '../shapes.ts';
  import Name from './Name.svelte';

  interface Props {
    items: readonly CalendarItem[];
    // Any day of the month
    day: Day;
    today: Day;
    long: Long;
    // Only on the page, where days and items open on the right
    chosen?: Day;
    link?: (day: Day, item?: CalendarItem) => string;
  }
  const { items, day: shown, today, long, chosen, link }: Props = $props();

  const NAMES_FROM_REM = 40;
  // As in the styles below
  const NUMBER_REM = 2;
  const LINE_REM = 1.375;
  const MAX_DOTS = 3;

  const weeks = $derived(listWeeks(shown));

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  let width = $state(0);
  let height = $state(0);
  const hasNames = $derived(width >= NAMES_FROM_REM * rem);
  const fitting = $derived(Math.max(1, Math.floor((height / rem / weeks.length - NUMBER_REM) / LINE_REM)));

  function describeCount({ length }: readonly CalendarItem[]) {
    if (!length) return '';
    return length === 1 ? ', 1 item' : `, ${length} items`;
  }
</script>

<div class={['month', { hasNames }]} bind:clientWidth={width}>
  <div class="weekdays small muted">
    {#each weeks[0]! as day (day)}<span>{describeWeekday(day)}</span>{/each}
  </div>
  <div class="weeks" bind:clientHeight={height}>
    {#each weeks as week (week[0])}
      <div class="week">
        {#each week as day (day)}
          {const found = $derived(listOn(items, day, long))}
          <svelte:element
            this={link ? 'a' : 'div'}
            class={['day', { isChosen: day === chosen, muted: !isSameMonth(day, shown) }]}
            href={link?.(day)}
            aria-label={link && describeDay(day) + describeCount(found)}
            aria-current={day === chosen ? 'true' : undefined}
            title={link || hasNames ? undefined : found.map(({ title }) => title).join('\n')}
          >
            <span class={['number small', { isToday: day === today }]}>{numberOf(day)}</span>
            {#if !hasNames}
              <span class="dots">
                {#each found.slice(0, MAX_DOTS) as item (item.key)}
                  <span class={{ isEvent: !item.isTask, isOpen: item.isTask && !item.isDone }}></span>
                {/each}
              </span>
            {/if}
          </svelte:element>
        {/each}

        {#if hasNames}
          {const lines = $derived(fitLines(fillLines(items, week, long), fitting))}
          <div class="lines small">
            {#each lines.shown as line, index (index)}
              {#each line as { item, from, to } (item.key + from)}
                <svelte:element
                  this={link ? 'a' : 'span'}
                  class={[
                    'item',
                    {
                      isEvent: !item.isTask,
                      isBar: long === 'One bar across the days' && item.day !== item.lastDay,
                      isOutside: week.slice(from, to + 1).every(day => !isSameMonth(day, shown)),
                    },
                  ]}
                  style:grid-area="{index + 1} / {from + 1} / auto / {to + 2}"
                  href={link?.(week[from]!, item)}
                  title={item.isMissing ? `${item.title} (missing)` : item.title}
                >
                  <Name {item} />
                </svelte:element>
              {/each}
            {/each}
            {#each week as day, index (day)}
              {const count = $derived(lines.hidden.filter(({ from, to }) => from <= index && index <= to).length)}
              {#if count}
                <span class="more muted" style:grid-area="{fitting} / {index + 1}">{count} more</span>
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .month {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .weekdays,
  .week,
  .lines {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .weekdays span {
    padding: 0.5rem 0 0.25rem;
    text-align: center;
  }

  .weeks {
    flex: 1;
    display: grid;
    grid-auto-rows: 1fr;
    min-height: 0;
    padding: 0 0.5rem 0.5rem;
    overflow-y: auto;
  }

  .week {
    position: relative;
  }

  .day {
    min-width: 0;
    min-height: 2.5rem;
    padding-top: 0.25rem;
    border-radius: var(--radius);
    text-align: center;
    text-decoration: none;
  }

  .day:not(.muted) {
    color: inherit;
  }

  /* High enough to tap */
  a.day {
    min-height: 3rem;
  }

  a.day:hover {
    background: var(--card);
  }

  .day.isChosen {
    background: var(--accent);
  }

  a:focus-visible {
    outline-offset: -2px;
  }

  .number {
    display: inline-grid;
    place-items: center;
    min-width: 1.5rem;
    height: 1.5rem;
    padding: 0 0.25rem;
    border-radius: var(--radius);
  }

  .number.isToday {
    background: var(--primary);
    color: var(--primary-foreground);
    font-weight: 600;
  }

  .dots {
    display: flex;
    justify-content: center;
    gap: 3px;
    margin-top: 2px;
  }

  .dots span {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--input);
  }

  .dots .isOpen {
    background: var(--heading);
  }

  .dots .isEvent {
    background: var(--primary);
  }

  .hasNames .weekdays span {
    padding: 0.5rem 0.625rem 0.375rem;
    text-align: start;
  }

  .hasNames .weeks {
    padding: 0;
  }

  .hasNames .week {
    border-top: 1px solid var(--border);
  }

  .hasNames .day {
    min-height: 3.5rem;
    padding: 0.25rem 0.375rem;
    border-radius: 0;
    text-align: start;
  }

  .hasNames .day + .day {
    border-left: 1px solid var(--border);
  }

  /* Over the days. What is not an item goes through to the day below it */
  .lines {
    position: absolute;
    inset: 1.875rem 0 auto;
    grid-auto-rows: 1.375rem;
    pointer-events: none;
  }

  .item,
  .more {
    margin-inline: 0.375rem;
    padding-inline: 0.375rem;
    line-height: 1.375rem;
    white-space: nowrap;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    border-radius: var(--radius);
    text-decoration: none;
    pointer-events: auto;
  }

  a.item:hover {
    background: var(--secondary);
  }

  .item.isEvent::before {
    content: '';
    flex: none;
    width: 2px;
    height: 0.875rem;
    background: var(--primary);
  }

  .item.isBar {
    margin-block: 1px;
    background: color-mix(in srgb, var(--primary) 20%, var(--background));
    line-height: 1.25rem;
  }

  a.item.isBar:hover {
    background: color-mix(in srgb, var(--primary) 30%, var(--background));
  }

  .item.isOutside {
    opacity: 0.75;
  }

  .more {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
