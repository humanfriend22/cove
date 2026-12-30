<script lang="ts">
  import { dismiss, notices } from '../data/notices.svelte.ts';
  import Icon from './Icon.svelte';
</script>

{#if notices.current}
  {const { text, action, isError } = $derived(notices.current)}
  <div class={['toast popup', { failed: isError }]} role={isError ? 'alert' : 'status'}>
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
    <button type="button" class="plain icon-button" onclick={dismiss} aria-label="Close">
      <Icon name="x" size={16} />
    </button>
  </div>
{/if}

<style>
  .toast {
    position: fixed;
    z-index: 2;
    bottom: 1.5rem;
    left: 50%;
    translate: -50% 0;
    display: flex;
    align-items: center;
    width: max-content;
    max-width: calc(100vw - 2rem);
  }
</style>
