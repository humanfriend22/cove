<script lang="ts">
  interface Props {
    title: string;
    text?: string;
    // With one of the last two
    action?: { label: string; path?: string; run?: () => unknown } | undefined;
  }
  const { title, text, action }: Props = $props();
</script>

<div class="empty">
  <h1>{title}</h1>
  {#if text}<p>{text}</p>{/if}
  {#if action?.path}
    <a class="button primary" href={action.path}>{action.label}</a>
  {:else if action}
    <button type="button" class="primary" onclick={action.run}>{action.label}</button>
  {/if}
</div>

<style>
  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  p {
    max-width: 24rem;
  }
</style>
