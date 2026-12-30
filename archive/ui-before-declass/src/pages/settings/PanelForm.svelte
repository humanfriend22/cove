<script lang="ts">
  import type { Snippet } from 'svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { Task } from '../../data/task.svelte.ts';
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
  const task = new Task();

  function save(event: SubmitEvent) {
    event.preventDefault();
    void task.run(async () => {
      await onsave();
      await router.navigate(back.path);
    });
  }
</script>

{#snippet footer()}
  {#if task.error}<p class="error" role="alert">{task.error}</p>{/if}
  <div class="actions stretch">
    <button type="button" onclick={() => router.navigate(back.path)}>Cancel</button>
    <button type="submit" form={id} disabled={task.isBusy || disabled}>Save</button>
  </div>
{/snippet}

<RightSidebar {title} {...subtitle ? { subtitle } : {}} {back} {footer}>
  <form class="panel-form" {id} onsubmit={save}>{@render children()}</form>
</RightSidebar>

<style>
  form {
    display: flex;
    flex-direction: column;
  }
</style>
