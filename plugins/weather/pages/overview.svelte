<script module lang="ts">
  import { service } from '@cove/sdk/builders';
  import { definePage, type Props } from '@cove/sdk/client';
  import type { weather } from '../weather.ts';

  export const page = definePage({
    label: 'Weather',
    description: 'The weather now and the next days',
    icon: 'cloud-sun',
    settings: {
      weather: service<typeof weather>('weather'),
    },
  });
</script>

<script lang="ts">
  import { degrees, findToday, sortDays } from '../days.ts';
  import Forecast from '../widgets/forecast.svelte';

  const { weather }: Props<typeof page> = $props();

  const today = $derived(findToday(sortDays(weather.data.forecast!)));

  let isRefreshing = $state(false);
  async function refresh() {
    isRefreshing = true;
    try {
      await weather.refresh();
    } finally {
      isRefreshing = false;
    }
  }
</script>

<div class="overview">
  <header>
    {#if today}
      <div>
        <h1>{degrees(today.now)}</h1>
        <p class="muted">{today.conditions}</p>
      </div>
    {/if}
    <button type="button" onclick={refresh} disabled={isRefreshing || !weather.running}>
      {isRefreshing ? 'Refreshing...' : 'Refresh'}
    </button>
  </header>
  <Forecast {weather} />
</div>

<style>
  .overview {
    width: 100%;
    max-width: 40rem;
    margin-inline: auto;
    padding: 2rem 1rem;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1.5rem;
  }

  h1 {
    font-size: 3rem;
    line-height: 1.1;
  }
</style>
