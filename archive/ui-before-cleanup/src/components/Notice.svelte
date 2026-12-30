<script lang="ts">
  import { dismiss, notices } from '../data/notices.svelte.ts';
  import Icon from './Icon.svelte';
</script>

{#if notices.current}
  {const { text, action, isError } = $derived(notices.current)}
  <div class={{ error: isError }} role={isError ? 'alert' : 'status'}>
    <span>{text}</span>
    {#if action}
      <button
        type="button"
        onclick={() => {
          void action.run();
          dismiss();
        }}
      >
        {action.label}
      </button>
    {/if}
    <button type="button" class="close" onclick={dismiss} aria-label="Close">
      <Icon name="x" size={16} />
    </button>
  </div>
{/if}

<style>
  @layer cove {
    div {
      position: fixed;
      z-index: 2;
      bottom: 1.5rem;
      left: 50%;
      translate: -50% 0;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      width: max-content;
      max-width: calc(100vw - 2rem);
      padding: 0.5rem 0.5rem 0.5rem 1rem;
      border: 1px solid var(--input);
      border-radius: var(--radius);
      background: var(--popover);
      color: var(--popover-foreground);
      box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
      animation: fade-in 180ms ease-out;
    }

    .error {
      border-color: var(--destructive);
    }

    .close {
      width: 2.25rem;
      padding: 0;
      border: 0;
    }
  }
</style>
