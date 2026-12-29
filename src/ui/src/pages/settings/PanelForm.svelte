<script lang="ts">
  import type { Snippet } from 'svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { router } from '../../router.ts';

  interface Props {
    title: string;
    subtitle?: string | undefined;
    // The list, which shows again after saving
    back: { path: '/settings/services' | '/settings/pages'; label: string; phoneLabel: string };
    disabled?: boolean;
    onsave: () => Promise<void>;
    children: Snippet;
  }
  const { title, subtitle, back, disabled = false, onsave, children }: Props = $props();

  const id = $props.id();
  let isSaving = $state(false);
  let error = $state<string>();

  async function save(event: SubmitEvent) {
    event.preventDefault();
    isSaving = true;
    error = undefined;
    try {
      await onsave();
      await router.navigate(back.path);
    } catch (reason) {
      error = (reason as Error).message;
    }
    isSaving = false;
  }
</script>

{#snippet footer()}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="buttons">
    <button type="button" onclick={() => router.navigate(back.path)}>Cancel</button>
    <button type="submit" form={id} disabled={isSaving || disabled}>Save</button>
  </div>
{/snippet}

<RightSidebar {title} {...subtitle ? { subtitle } : {}} {back} {footer}>
  <form {id} onsubmit={save}>{@render children()}</form>
</RightSidebar>

<style>
  @layer cove {
    form {
      display: flex;
      flex-direction: column;
      gap: 1.125rem;
      padding: 1rem;
    }

    .error {
      margin-bottom: 0.75rem;
      color: var(--destructive);
    }

    .buttons {
      display: flex;
      gap: 0.5rem;
    }

    .buttons button {
      flex: 1;
      height: 2.25rem;
    }
  }
</style>
