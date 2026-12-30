<script lang="ts">
  interface Props {
    question: string;
    // What happens, one line each
    effects: string[];
    onkeep: () => void;
    ondelete: () => Promise<unknown>;
  }
  const { question, effects, onkeep, ondelete }: Props = $props();

  let isDeleting = $state(false);
  let error = $state<string>();

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    // So that what is behind does not close too
    event.preventDefault();
    onkeep();
  }

  async function confirm() {
    isDeleting = true;
    error = undefined;
    try {
      await ondelete();
    } catch (reason) {
      error = (reason as Error).message;
    }
    isDeleting = false;
  }
</script>

<!-- Not a dialog that blocks: the page behind stays usable -->
<div role="alertdialog" aria-label={question} tabindex="-1" {onkeydown}>
  <p class="question">{question}</p>
  {#each effects as effect (effect)}<p>{effect}</p>{/each}
  {#if error}<p class="error">{error}</p>{/if}
  <div class="buttons">
    <button type="button" onclick={onkeep} {@attach node => node.focus()}>Keep</button>
    <button type="button" class="danger filled" onclick={confirm} disabled={isDeleting}>
      Delete
    </button>
  </div>
</div>

<style>
  @layer cove {
    [role='alertdialog'] {
      position: fixed;
      /* Above a message, which is in the same place */
      z-index: 3;
      bottom: 1.5rem;
      left: 50%;
      translate: -50% 0;
      width: min(24rem, calc(100vw - 2rem));
      max-height: calc(100dvh - 3rem);
      overflow-y: auto;
      padding: 0.875rem 1rem;
      border: 1px solid var(--destructive);
      border-radius: var(--radius);
      background: var(--popover);
      color: var(--popover-foreground);
      box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
      animation: rise 180ms ease-out;
    }

    @keyframes rise {
      from {
        opacity: 0;
        translate: -50% 0.75rem;
      }
    }

    .question {
      margin-bottom: 0.375rem;
      color: var(--heading);
      font-weight: 500;
    }

    .error {
      color: var(--destructive);
    }

    .buttons {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }
  }
</style>
