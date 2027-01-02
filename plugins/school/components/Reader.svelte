<!-- What is open: its text, and what is before and after it in the list -->
<script lang="ts">
  import { describeScore, describeType, formatNumber, type Entry, type Task } from '../classes.ts';
  import { countDaysUntil, describeFully, isDone, isDoneBySource, isLocked, isMissing } from '../due.ts';
  import { hostOf, webAddress } from '../place.ts';
  import Html from './Html.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    entry: Entry;
    previous: Entry | undefined;
    next: Entry | undefined;
    now: Date;
    // The address of the list, for the phone version
    back: string;
    onstep: (entry: Entry) => void;
    ontick: (task: Task) => void;
  }
  const { entry, previous, next, now, back, onstep, ontick }: Props = $props();

  const item = $derived(entry.kind === 'item' ? entry : undefined);
  const event = $derived(entry.kind === 'event' ? entry : undefined);
  const task = $derived(entry.kind === 'task' ? entry : item?.task);
  const lockedUntil = $derived(item && isLocked(item.module, now) ? item.module.unlockAt : null);

  // An item that is an assignment leaves these to the assignment
  const text = $derived((task ?? entry).record.text);
  const url = $derived(webAddress((task ?? entry).record.url));
  // To another site than that of the source
  const isLink = $derived(item?.record.type === 'ExternalUrl' && url !== undefined);

  const nothing = $derived.by(() => {
    if (lockedUntil !== null) return 'This module is still locked.';
    if (isLink) return 'This is on another site, and opens in a new tab.';
    if (item?.record.type === 'File') return 'Files cannot be read in Cove yet.';
    return 'Nothing more was written about this.';
  });

  const isToday = (date: string) => countDaysUntil(date, now) === 0;

  function onkeydown(event: KeyboardEvent) {
    // With another key it is the browser's, such as Alt and left for Back
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if ((event.target as Element).closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable]'))
      return;
    const to = { ArrowLeft: previous, ArrowRight: next }[event.key];
    if (to) onstep(to);
  }
</script>

<svelte:window {onkeydown} />

<article>
  <header>
    <a class="back" href={back}><Icon name="chevron-left" size={16} />Back</a>
    <div class="about">
      <p class="small muted">{item ? item.module.name : entry.schoolClass.name}</p>
      <h1>{entry.title}</h1>
      <p class="facts">
        {#if task}
          {const record = $derived(task.record)}
          {const score = $derived(describeScore(record))}
          {#if record.due !== null}
            <span>
              <span class="muted">Due</span>
              <b class={{ warning: isToday(record.due) && !isDone(record) }}>{describeFully(record.due, now)}</b>
            </span>
          {/if}
          {#if score !== null}
            <span><span class="muted">Score</span> <b>{score}</b></span>
          {:else if record.points !== null}
            <span><span class="muted">Points</span> <b>{formatNumber(record.points)}</b></span>
          {/if}
          {#if isMissing(record)}<span class="error">Missing</span>{/if}
        {:else if event}
          <span>
            <span class="muted">On</span>
            <b class={{ warning: isToday(event.date) }}>
              {describeFully(event.date, now, event.isAllDay)}
              {#if countDaysUntil(event.until, new Date(event.date)) > 0}
                to {describeFully(event.until, now, true)}
              {/if}
            </b>
          </span>
        {:else if item}
          <span class="muted">{describeType(item)}</span>
        {/if}
        {#if lockedUntil !== null}
          <span><span class="muted">Opens</span> <b>{describeFully(lockedUntil, now)}</b></span>
        {/if}
      </p>
    </div>
    <div class="actions">
      {#if url && lockedUntil === null}
        <a class={['button', { primary: isLink }]} href={url} target="_blank" rel="noopener noreferrer">
          {isLink ? `Open ${hostOf(url)}` : `Open in ${entry.sourceName}`}
          <Icon name="external-link" size={16} />
        </a>
      {/if}
      {#if task && !isDoneBySource(task.record)}
        <label class="button" title={task.canBeTicked ? undefined : `${task.sourceName} has no field for Done`}>
          <input
            type="checkbox"
            checked={isDone(task.record)}
            disabled={!task.canBeTicked}
            onchange={() => ontick(task)}
          />
          Done
        </label>
      {/if}
    </div>
  </header>

  <!-- Another text starts at its top -->
  {#key entry.key}
    <div class="text">
      <div>
        {#if text}
          <Html {text} />
        {:else}
          <p class="muted">{nothing}</p>
        {/if}
      </div>
    </div>
  {/key}

  <footer>
    <button type="button" title="Previous (left arrow)" disabled={!previous} onclick={() => onstep(previous!)}>
      <Icon name="chevron-left" size={16} />
      <span class="muted">Previous</span>
      <b>{previous?.title}</b>
    </button>
    <button type="button" title="Next (right arrow)" disabled={!next} onclick={() => onstep(next!)}>
      <span class="muted">Next</span>
      <b>{next?.title}</b>
      <Icon name="chevron-right" size={16} />
    </button>
  </footer>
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
    gap: 1.5rem;
    min-height: 6.75rem;
    padding: 0.875rem 2rem 0.75rem;
    border-bottom: 1px solid var(--border);
  }

  .back {
    display: none;
  }

  .about {
    flex: 1;
    min-width: 0;
  }

  h1 {
    margin: 0.125rem 0 0.25rem;
    overflow-wrap: anywhere;
    font-size: 1.5rem;
    line-height: 2rem;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 2rem;
    min-height: 1.25rem;
  }

  .facts b {
    font-weight: 400;
  }

  .facts b:not(.warning) {
    color: var(--heading);
  }

  .actions {
    display: flex;
    gap: 0.5rem;
  }

  .actions .button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    white-space: nowrap;
    cursor: pointer;
  }

  .actions .button:not(.primary):hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  .text {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .text > div {
    max-width: 46rem;
    padding: 1.5rem 2rem;
  }

  footer {
    flex: none;
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.75rem 2rem;
    border-top: 1px solid var(--border);
  }

  footer button {
    flex: 0 1 auto;
    gap: 0.625rem;
    min-width: 0;
    max-width: 20rem;
  }

  footer b {
    min-width: 0;
    overflow: hidden;
    color: var(--heading);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container (width < 44rem) {
    article {
      display: block;
      overflow-y: auto;
    }

    header {
      display: block;
      min-height: 0;
      padding: 0 1rem 0.875rem;
    }

    .back {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      height: 3.25rem;
      margin: 0 -1rem 0.75rem;
      padding: 0 1rem;
      border-bottom: 1px solid var(--border);
      color: inherit;
      text-decoration: none;
    }

    .actions {
      margin-top: 0.875rem;
    }

    .actions .button {
      flex: 1;
      height: 2.75rem;
    }

    .text > div {
      padding: 1.25rem 1rem;
    }

    footer {
      padding: 1rem;
    }

    footer button {
      flex: 1 1 0;
      max-width: none;
      height: 2.75rem;
      padding: 0 0.625rem;
    }

    footer .muted {
      display: none;
    }

    footer b {
      flex: 1;
      text-align: left;
    }

    footer button:last-child b {
      text-align: right;
    }
  }
</style>
