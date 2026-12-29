<script lang="ts">
  interface Props {
    // Such as "service"
    what: string;
    name: string;
    // What stops working, or uses it
    effects: string[];
    kept: string;
    ondelete: () => Promise<void>;
  }
  const { what, name, effects, kept, ondelete }: Props = $props();

  let isAsking = $state(false);
  let isDeleting = $state(false);
  let error = $state<string>();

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

{#if isAsking}
  <div class="box" role="alert">
    <p class="question">Delete {name}?</p>
    {#each effects as effect (effect)}<p>{effect}</p>{/each}
    <p class="kept">{kept}</p>
    {#if error}<p class="error">{error}</p>{/if}
    <div class="buttons">
      <button type="button" onclick={() => (isAsking = false)} {@attach node => node.focus()}>
        Keep
      </button>
      <button type="button" class="delete" onclick={confirm} disabled={isDeleting}>Delete</button>
    </div>
  </div>
{:else}
  <div>
    <button type="button" class="ask" onclick={() => (isAsking = true)}>Delete {what}</button>
    <p class="kept">{kept}</p>
  </div>
{/if}

<style>
  @layer cove {
    .box {
      padding: 0.75rem;
      border: 1px solid var(--destructive);
      border-radius: var(--radius);
    }

    .question {
      margin-bottom: 0.375rem;
      color: var(--heading);
      font-weight: 500;
    }

    .kept {
      margin-top: 0.375rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    .ask,
    .error {
      color: var(--destructive);
    }

    .buttons {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }

    .delete,
    .delete:hover:not(:disabled) {
      border-color: var(--destructive);
      background: var(--destructive);
      color: var(--destructive-foreground);
      font-weight: 600;
    }
  }
</style>
