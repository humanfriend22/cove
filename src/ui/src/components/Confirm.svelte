<script lang="ts">
  import { atBottom, floating as float } from '../data/floating.ts';
  import { Task } from '../data/task.svelte.ts';

  interface Props {
    question: string;
    // What its button does
    action?: string;
    // What happens, one line each
    effects: string[];
    // What stays
    kept?: string;
    // Over the page, and not in the place of the button that asked
    floating?: boolean;
    onkeep: () => void;
    ondelete: () => Promise<unknown>;
  }
  const {
    question,
    action = 'Delete',
    effects,
    kept,
    floating = false,
    onkeep,
    ondelete,
  }: Props = $props();

  const task = new Task();
  // Only that it is over the page is chosen by who asks
  const place = $derived(floating && float({ start: atBottom }));

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    // So that what is behind does not close too
    event.preventDefault();
    onkeep();
  }
</script>

<!-- Not a dialog that blocks: the page behind stays usable -->
<div
  class={['confirm', { popup: floating }]}
  role={floating ? 'alertdialog' : 'alert'}
  aria-label={question}
  tabindex="-1"
  {onkeydown}
  {@attach place}
>
  <p class="question">{question}</p>
  {#each effects as effect (effect)}<p>{effect}</p>{/each}
  {#if kept}<p class="kept muted small">{kept}</p>{/if}
  {#if task.error}<p class="error">{task.error}</p>{/if}
  <div class="actions">
    <button type="button" onclick={onkeep} {@attach node => node.focus()}>Keep</button>
    <button
      type="button"
      class="danger filled"
      onclick={() => task.run(ondelete)}
      disabled={task.isBusy}
    >
      {action}
    </button>
  </div>
</div>

<style>
  .popup {
    position: fixed;
    z-index: 3;
    width: min(24rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 3rem);
    overflow-y: auto;
  }
</style>
