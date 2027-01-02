<script lang="ts">
  import { describeDay, type Day } from '../days.ts';
  import { describe, listOn, type CalendarItem } from '../items.ts';
  import Name from './Name.svelte';
  import Tick from './Tick.svelte';

  interface Props {
    day: Day;
    items: readonly CalendarItem[];
    today: Day;
    link: (day: Day, item?: CalendarItem) => string;
  }
  const { day, items, today, link }: Props = $props();

  const found = $derived(listOn(items, day));
</script>

<section aria-label={describeDay(day)}>
  <header>
    <h2>{describeDay(day)}</h2>
    {#if day === today}<span class="small today">Today</span>{/if}
  </header>
  {#if found.length}
    <ul>
      {#each found as item (item.key)}
        <li>
          {#if item.isTask}<Tick {item} />{:else}<span class="bar"></span>{/if}
          <a href={link(day, item)}>
            <Name {item} />
            <span class="small muted">{describe(item)}</span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Nothing on this day</p>
  {/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 3.5rem;
    padding: 0 1.25rem;
    border-bottom: 1px solid var(--border);
  }

  h2 {
    flex: 1;
  }

  .today {
    color: var(--primary);
  }

  ul {
    flex: 1;
    min-height: 0;
    padding: 0.375rem 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    padding-left: 1.25rem;
  }

  li:hover {
    background: var(--secondary);
  }

  /* As wide as a checkbox, so that the names line up */
  .bar {
    flex: none;
    width: 1rem;
    height: 1.5rem;
    background: linear-gradient(var(--primary), var(--primary)) center / 2px 100% no-repeat;
  }

  a {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    min-height: 3.25rem;
    padding: 0.5rem 1.25rem 0.5rem 0;
    overflow-wrap: anywhere;
    text-decoration: none;
  }

  a:focus-visible {
    outline-offset: -2px;
  }

  p {
    padding: 1.25rem;
  }

  @container (width < 44rem) {
    header {
      min-height: 3rem;
      padding: 0 1rem;
    }

    li {
      padding-left: 1rem;
    }

    p {
      padding: 1rem;
    }
  }
</style>
