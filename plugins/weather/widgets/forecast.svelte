<script module lang="ts">
  import { service } from '@cove/sdk/builders';
  import { defineWidget, useStatus, type Props } from '@cove/sdk/client';
  import type { weather } from '../weather.ts';

  export const widget = defineWidget({
    label: 'Forecast',
    size: { default: ['24rem', '20rem'], min: ['12rem', '9rem'] },
    settings: {
      weather: service<typeof weather>('weather'),
    },
  });

  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
</script>

<script lang="ts">
  const { weather }: Props<typeof widget> = $props();

  const days = $derived(
    [...weather.data.forecast!].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')),
  );
  // Days that have passed keep their temperature, so the last one that has it is today
  const today = $derived(days.findLast(day => day.now !== null));
  const coming = $derived(today ? days.filter(day => day.date! >= today.date!) : []);

  const degrees = (value: number | null) => (value === null ? '–' : `${Math.round(value)}°`);
  // Without a time, the date would be read as UTC and could show the day before
  const nameOf = (date: string) =>
    date === today?.date ? 'Today' : weekday.format(new Date(`${date}T00:00`));

  useStatus(() => today && { text: `${degrees(today.now)} now` });
</script>

{#if coming.length}
  <ul>
    {#each coming as day (day.id)}
      <li>
        <span class="day">{nameOf(day.date!)}</span>
        <span class="conditions">{day.conditions}</span>
        <span class="rain muted">{day.rain ? `${day.rain}%` : ''}</span>
        <span>{degrees(day.high)} <span class="muted">{degrees(day.low)}</span></span>
      </li>
    {/each}
  </ul>
  <p class="small muted">
    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
      Weather data by Open-Meteo.com
    </a>
  </p>
{:else}
  <p class="muted">No forecast yet</p>
{/if}

<style>
  ul {
    list-style: none;
    padding: 0;
  }

  ul,
  p {
    padding-inline: var(--inset);
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    height: var(--row);
    white-space: nowrap;
    scroll-snap-align: start;
  }

  .day {
    width: 3.5rem;
  }

  .conditions {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rain {
    width: 2.5rem;
    text-align: right;
  }

  @container (width < 18rem) {
    .rain {
      display: none;
    }
  }
</style>
