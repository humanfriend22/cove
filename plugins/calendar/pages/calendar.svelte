<script module lang="ts">
  import { definePage, type Props } from '@cove/sdk/client';
  import { createSubscriber } from 'svelte/reactivity';
  import { longSetting, showSetting } from '../shapes.ts';

  export const page = definePage({
    label: 'Calendar',
    description: '',
    icon: 'calendar',
    settings: { show: showSetting, long: longSetting },
  });

  // Also runs when Cove itself changes the address, such as by a click on the page's icon, unlike hashchange
  const trackAddress = createSubscriber(update => {
    navigation.addEventListener('currententrychange', update);
    return () => navigation.removeEventListener('currententrychange', update);
  });
</script>

<script lang="ts">
  import DayList from '../components/Day.svelte';
  import Filter from '../components/Filter.svelte';
  import Icon from '../components/Icon.svelte';
  import Item from '../components/Item.svelte';
  import Month from '../components/Month.svelte';
  import Week from '../components/Week.svelte';
  import {
    addDays,
    addMonths,
    describeDays,
    describeMonth,
    isSameMonth,
    listWeek,
    readToday,
    type Day,
  } from '../days.ts';
  import { distinct, readItems, type CalendarItem } from '../items.ts';
  import { linkTo, parsePlace } from '../place.ts';

  const { show, long }: Props<typeof page> = $props();

  const today = $derived(readToday());

  const place = $derived.by(() => {
    trackAddress();
    return parsePlace(location.hash);
  });
  const day = $derived(place.day ?? today);
  const at = $derived(place.at ?? day);

  // Zero where the styles below hide the choice, since there is no room for a week
  let choiceWidth = $state(0);
  const isWeek = $derived(place.view === 'week' && choiceWidth > 0);
  const week = $derived(listWeek(day));
  const title = $derived(isWeek ? describeDays(week[0]!, week[6]!) : describeMonth(at));

  // Each page has its own
  const storageKey = `calendar ${location.pathname} off`;
  let off = $state.raw<string[]>(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  function turnOff(ids: string[]) {
    off = ids;
    localStorage.setItem(storageKey, JSON.stringify(ids));
  }

  const collections = $derived(distinct(show));
  const items = $derived(readItems(collections.filter(({ id }) => !off.includes(id))));
  const open = $derived(items.find(({ key }) => key === place.item));

  // The month stays where it is when a day of another one is opened
  const link = (to: Day, item?: CalendarItem) =>
    linkTo({
      view: place.view,
      day: to,
      at: isWeek || isSameMonth(to, at) ? undefined : at,
      item: item?.key,
    });

  // In place of the one before, so that Back does not go through all of them
  const goTo = (to: Day) => location.replace(linkTo({ view: place.view, day: to === today ? undefined : to }));
  function move(by: number) {
    const to = isWeek ? addDays(day, by * 7) : addMonths(at, by);
    goTo(!isWeek && isSameMonth(to, today) ? today : to);
  }
</script>

<div class="calendar">
  <div class={['columns', { isReading: open }]}>
    <section aria-label={title}>
      <header>
        <h1>{title}</h1>
        <button type="button" onclick={() => goTo(today)}>Today</button>
        <button type="button" class="step" aria-label="Previous" title="Previous" onclick={() => move(-1)}>
          <Icon name="chevron-left" />
        </button>
        <button type="button" class="step" aria-label="Next" title="Next" onclick={() => move(1)}>
          <Icon name="chevron-right" />
        </button>
        <nav aria-label="What to see" bind:clientWidth={choiceWidth}>
          <a href={linkTo({ day: place.day })} aria-current={isWeek ? undefined : 'page'}>Month</a>
          <a href={linkTo({ view: 'week', day: place.day })} aria-current={isWeek ? 'page' : undefined}>Week</a>
        </nav>
        <Filter {collections} {off} onchange={turnOff} />
      </header>
      {#if isWeek}
        <Week days={week} {items} {today} {long} chosen={day} {link} />
      {:else}
        <Month {items} day={at} {today} {long} chosen={day} {link} />
      {/if}
    </section>

    {#if open}
      <!-- Another text starts at its top -->
      {#key open.key}
        <Item item={open} {day} back={link(day)} />
      {/key}
    {:else}
      <DayList {day} {items} {today} {link} />
    {/if}
  </div>
</div>

<style>
  .calendar {
    container-type: inline-size;
    width: 100%;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 23rem;
    height: calc(100dvh - var(--bar-height, 0px));
  }

  .columns > :global(*) {
    min-width: 0;
    min-height: 0;
  }

  .columns > :global(* + *) {
    border-left: 1px solid var(--border);
  }

  section {
    display: flex;
    flex-direction: column;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 3.5rem;
    padding: 0 1rem 0 1.25rem;
    border-bottom: 1px solid var(--border);
  }

  h1 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .step {
    width: 2.125rem;
    height: 2.125rem;
    padding: 0;
  }

  nav {
    flex: none;
    display: flex;
    width: 11rem;
    padding: 0.1875rem;
    border-radius: var(--radius);
    background: var(--card);
  }

  nav a {
    flex: 1;
    padding: 0.25rem;
    border-radius: var(--radius);
    color: inherit;
    text-align: center;
    text-decoration: none;
  }

  nav a:hover {
    color: var(--primary);
  }

  nav a[aria-current] {
    background: var(--accent);
    color: var(--accent-foreground);
  }

  @container (width < 64rem) {
    .columns {
      grid-template-columns: minmax(0, 1fr) 17rem;
    }

    nav {
      width: 9rem;
    }
  }

  /* A week would only have a few letters per line. The month has dots from here on */
  @container (width < 57rem) {
    nav {
      display: none;
    }
  }

  /* The day is below the month, and what is open takes the place of both */
  @container (width < 44rem) {
    .columns {
      display: flex;
      flex-direction: column;
    }

    .columns > :global(* + *) {
      flex: 1;
      border-top: 1px solid var(--border);
      border-left: 0;
    }

    .columns.isReading > section {
      display: none;
    }

    .columns.isReading > :global(* + *) {
      border-top: 0;
    }

    section {
      flex: none;
    }

    header {
      gap: 0;
      height: 3.25rem;
      padding: 0 0.5rem 0 1rem;
    }

    header button {
      height: 2.75rem;
      border: 0;
    }

    .step {
      width: 2.75rem;
    }
  }
</style>
