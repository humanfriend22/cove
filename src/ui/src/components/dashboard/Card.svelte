<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import { onMount } from 'svelte';
  import type { WidgetInfo } from '#protocol/browser.ts';
  import { setStatusSetter, type Status } from '#sdk/client/status.svelte.ts';
  import { afterPaint } from '../../data/after-paint.ts';
  import { follow } from '../../data/cove.svelte.ts';
  import { describePluginProblem } from '../../data/plugins.svelte.ts';
  import { findWorstProblem } from '../../data/problems.ts';
  import {
    buildProps,
    checkSettings,
    findServicesOf,
    findWidget,
    nameOf,
    usesDocuments,
  } from '../../data/widgets.svelte.ts';
  import Icon from '../Icon.svelte';

  interface Props {
    info: WidgetInfo;
    // While the page is edited, so nothing inside can be pressed
    inert?: boolean;
    // Looks like part of what is around it
    borderless?: boolean | undefined;
    // What to say instead of showing the widget
    tooSmall?: string | undefined;
  }
  const { info, inert = false, borderless = false, tooSmall }: Props = $props();

  // Of the width of the card, as in the design
  const BARS = [78, 54, 66, 47, 72, 60, 50, 69];

  // High enough to tap
  const MIN_ROW_REM = 2.75;
  const minRow = MIN_ROW_REM * parseFloat(getComputedStyle(document.documentElement).fontSize);
  let space = $state.raw<DOMRectReadOnly>();
  // As many whole rows as fit, which together fill the card
  const row = $derived(space && space.height / Math.max(1, Math.floor(space.height / minRow)));

  const file = $derived(findWidget(info));
  const Widget = $derived(file?.default);
  const pluginProblem = $derived(
    info.plugin === null ? undefined : describePluginProblem(info.plugin),
  );
  const title = $derived(nameOf(info));
  const widgetProps = $derived(file && buildProps(file.widget, () => info.settings));
  $effect(() => {
    if (file && usesDocuments(file.widget.settings)) return follow({ topic: 'documents' });
  });
  const { isLoading, missing } = $derived(
    file
      ? checkSettings(file.widget, info.settings)
      : { isLoading: file === undefined, missing: undefined },
  );
  const problem = $derived(
    file && findWorstProblem(findServicesOf(file.widget, info.settings), true),
  );

  // The card shows first, since a widget with much data takes a moment to draw
  let isPainted = $state(false);
  onMount(() => {
    afterPaint(() => (isPainted = true));
  });

  // Set while the widget is stopped by an error
  let retry: (() => void) | undefined;
  function tryAgain() {
    const reset = retry;
    retry = undefined;
    reset?.();
  }

  // The error may have come from a setting the user was still typing
  $effect(() => {
    void info.settings;
    tryAgain();
  });

  let status = $state.raw<Status | null>(null);
  setStatusSetter(value => (status = value));
</script>

{#snippet notice(text: string, action?: { label: string; run: () => unknown })}
  <div class="card-notice">
    <p>{text}</p>
    {#if action}<button type="button" onclick={action.run}>{action.label}</button>{/if}
  </div>
{/snippet}

{#snippet warning({ text, path }: { text: string; path: string })}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <a {...props} class="warning" type={undefined} href={path} aria-label={text}>
          <Icon name="triangle-exclamation-point" />
        </a>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content sideOffset={8}>{text}</Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/snippet}

<section class={['card', { borderless }]} aria-label={title} aria-busy={isLoading} {inert}>
  {#if isLoading}
    <div class="card-loading">
      {#each BARS as width (width)}
        <span style:width="{width}%"></span>
      {/each}
    </div>
  {:else}
    {#if file?.widget.title !== false}
      <header>
        <h2>{title}</h2>
        {#if status}<span class={['status muted', status.level]}>{status.text}</span>{/if}
        {#if problem}{@render warning(problem)}{/if}
      </header>
    {/if}
    <div class="content" bind:contentRect={space} style:--fitting-row={row && `${row}px`}>
      {#if pluginProblem}
        {@render notice(pluginProblem.text, pluginProblem.action)}
      {:else if !Widget}
        {@render notice('This widget could not be loaded')}
      {:else if missing}
        {@render notice(missing)}
      {:else if tooSmall}
        {@render notice(tooSmall)}
      {:else if isPainted}
        <svelte:boundary
          onerror={(error, reset) => {
            console.error(error);
            retry = reset;
          }}
        >
          <Widget {...widgetProps} />
          {#snippet failed()}
            {@render notice('This widget stopped working', { label: 'Try again', run: tryAgain })}
          {/snippet}
        </svelte:boundary>
      {/if}
    </div>
    {#if problem && file?.widget.title === false}
      <div class="corner">{@render warning(problem)}</div>
    {/if}
  {/if}
</section>

<style>
  .card {
    /* For widgets, see .agents/docs/plan/10-sdk.md */
    --inset: 1rem;
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  /* Starts and ends where the text around it does */
  .borderless {
    --inset: 0rem;
    border-inline-width: 0;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
  }

  h2 {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status,
  a {
    flex: none;
  }

  a {
    display: flex;
  }

  .corner {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
  }

  .content {
    flex: 1;
    min-height: 0;
    overflow: auto;
    container-type: size;
    /* Only for widgets that ask for it with scroll-snap-align */
    scroll-snap-type: y proximity;
    /* For widgets, see .agents/docs/plan/10-sdk.md */
    --row: var(--fitting-row, 2.75rem);
  }

  /* There the card is as high as its content, so there is no height to divide */
  :global(.stacked) .content {
    container-type: inline-size;
    --row: 2.75rem;
  }

  /* A document keeps its layout in such a card, and so the heights of what is in it */
  :global(.grid-block:not(.stacked)) .content {
    container-type: size;
    --row: var(--fitting-row, 2.75rem);
  }

  .card-notice {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100%;
  }

  .card-loading {
    display: flex;
    flex-direction: column;
  }
</style>
