<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import type { WidgetInfo } from '#protocol/browser.ts';
  import { setStatusSetter, type Status } from '#sdk/client/status.svelte.ts';
  import { findWorstProblem } from '../data/problems.ts';
  import { buildProps, checkSettings, findServicesOf, findWidget } from '../data/widgets.svelte.ts';
  import Icon from './Icon.svelte';

  interface Props {
    info: WidgetInfo;
    // While the page is edited, so nothing inside can be pressed
    inert?: boolean;
    // What to say instead of showing the widget
    tooSmall?: string | undefined;
  }
  const { info, inert = false, tooSmall }: Props = $props();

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
  const title = $derived(info.label ?? file?.widget.label ?? info.type);
  const widgetProps = $derived(file && buildProps(file.widget, () => info.settings));
  const { isLoading, missing } = $derived(
    file
      ? checkSettings(file.widget, info.settings)
      : { isLoading: file === undefined, missing: undefined },
  );
  const problem = $derived(
    file && findWorstProblem(findServicesOf(file.widget, info.settings), true),
  );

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

{#snippet notice(text: string, retry?: () => void)}
  <div class="notice">
    <p>{text}</p>
    {#if retry}<button onclick={retry}>Try again</button>{/if}
  </div>
{/snippet}

{#snippet warning({ text, path }: { text: string; path: string })}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <a {...props} type={undefined} href={path} aria-label={text}>
          <Icon name="triangle-exclamation-point" />
        </a>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content sideOffset={8}>{text}</Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/snippet}

<section aria-label={title} aria-busy={isLoading} {inert}>
  {#if isLoading}
    <div class="bars">
      {#each BARS as width (width)}
        <span style:width="{width}%"></span>
      {/each}
    </div>
  {:else}
    {#if file?.widget.title !== false}
      <header>
        <h2>{title}</h2>
        {#if status}<span class={['status', status.level]}>{status.text}</span>{/if}
        {#if problem}{@render warning(problem)}{/if}
      </header>
    {/if}
    <div class="content" bind:contentRect={space} style:--fitting-row={row && `${row}px`}>
      {#if !Widget}
        {@render notice('This widget could not be loaded')}
      {:else if missing}
        {@render notice(missing)}
      {:else if tooSmall}
        {@render notice(tooSmall)}
      {:else}
        <svelte:boundary
          onerror={(error, reset) => {
            console.error(error);
            retry = reset;
          }}
        >
          <Widget {...widgetProps} />
          {#snippet failed()}
            {@render notice('This widget stopped working', tryAgain)}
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
  @layer cove {
    section {
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--card);
      color: var(--card-foreground);
    }

    header {
      flex: none;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--border);
    }

    h2 {
      flex: 1;
      overflow: hidden;
      font-size: 0.875rem;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .status {
      flex: none;
      color: var(--muted-foreground);
    }

    .success {
      color: var(--success);
    }

    .warning {
      color: var(--warning);
    }

    .error {
      color: var(--destructive);
    }

    a {
      flex: none;
      display: flex;
      color: var(--warning);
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

    .notice {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      min-height: 100%;
      padding: 1rem;
      text-align: center;
    }

    .bars {
      display: flex;
      flex-direction: column;
      gap: 1.75rem;
      padding: 1rem;
      animation: fade 1.6s ease-in-out infinite alternate;
    }

    .bars span {
      height: 0.75rem;
      border-radius: var(--radius);
      background: var(--border);
    }

    @keyframes fade {
      from {
        opacity: 0.55;
      }
    }
  }
</style>
