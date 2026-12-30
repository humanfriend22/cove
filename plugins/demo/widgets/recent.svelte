<script module lang="ts">
  import { service } from '@cove/sdk/builders';
  import { defineWidget, useStatus, type Props } from '@cove/sdk/client';
  import type { ticker as Ticker } from '../index.ts';

  export const widget = defineWidget({
    label: 'Recent items',
    size: { default: ['24rem', '20rem'], min: ['14rem', '10rem'] },
    settings: { ticker: service<typeof Ticker>('ticker') },
  });
</script>

<script lang="ts">
  const { ticker }: Props<typeof widget> = $props();

  const left = $derived(ticker.data.items.filter(({ done }) => !done).length);
  useStatus(() => left > 0 && { text: `${left} left` });
</script>

<ul>
  <li><button onclick={() => ticker.add()} disabled={!ticker.running}>Add one now</button></li>
  {#each ticker.data.items as item (item.id)}
    <li>
      <label><input type="checkbox" bind:checked={item.done} /> <span>{item.title}</span></label>
    </li>
  {:else}
    <li>Nothing yet</li>
  {/each}
</ul>

<style>
  ul {
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    height: var(--row);
    scroll-snap-align: start;
    padding: 0 var(--inset);
  }

  li + li {
    border-top: 1px solid var(--border);
  }

  label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  input {
    flex: none;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
