<!-- What is open, in place of its day -->
<script lang="ts">
  import { describeDay, type Day } from '../days.ts';
  import { describeTime, type CalendarItem } from '../items.ts';
  import { hostOf, webAddress } from '../place.ts';
  import Html from './Html.svelte';
  import Icon from './Icon.svelte';
  import Tick from './Tick.svelte';

  interface Props {
    item: CalendarItem;
    day: Day;
    back: string;
  }
  const { item, day, back }: Props = $props();

  const url = $derived(webAddress(item.link));
  const sources = $derived(`From ${[item.collection.label, ...item.alsoIn].join(', also in ')}`);
</script>

<article>
  <header>
    <a href={back}><Icon name="chevron-left" />{describeDay(day)}</a>
    {#if item.isTask}
      <label class="button"><Tick {item} />Done</label>
    {/if}
  </header>
  <div class="about">
    <h2>{item.title}</h2>
    <p>
      <span class="time">{describeTime(item) || 'By the end of the day'}</span>
      {#if item.isMissing}<span class="error">Missing</span>{/if}
    </p>
    <p class="small muted">{sources}</p>
    {#if url}
      <a class="button" href={url} target="_blank" rel="noopener noreferrer">
        Open {hostOf(url)}
        <Icon name="external-link" />
      </a>
    {/if}
  </div>
  <div class="text">
    {#if item.text}
      <Html text={item.text} />
    {:else}
      <p class="muted">Nothing more was written about this.</p>
    {/if}
  </div>
</article>

<style>
  article {
    display: flex;
    flex-direction: column;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 3.5rem;
    padding: 0 1.25rem;
    border-bottom: 1px solid var(--border);
  }

  header > a {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: inherit;
    text-decoration: none;
  }

  header > a:hover {
    color: var(--primary);
  }

  .button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    white-space: nowrap;
    cursor: pointer;
  }

  .button:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  .about {
    flex: none;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--border);
  }

  h2 {
    overflow-wrap: anywhere;
    font-size: 1.25rem;
    line-height: 1.75rem;
  }

  .about p {
    margin-top: 0.25rem;
  }

  .time {
    color: var(--heading);
  }

  .about .button {
    max-width: 100%;
    margin-top: 0.875rem;
  }

  .text {
    flex: 1;
    min-height: 0;
    padding: 1.25rem;
    overflow-y: auto;
  }

  @container (width < 44rem) {
    header {
      min-height: 3rem;
      padding: 0 1rem;
    }

    .about,
    .text {
      padding-inline: 1rem;
    }
  }
</style>
