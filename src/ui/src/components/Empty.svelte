<script lang="ts">
  interface Props {
    title: string;
    text?: string;
    action?: { label: string; path: string };
  }
  const { title, text, action }: Props = $props();
</script>

<div class="empty">
  <h1>{title}</h1>
  {#if text}<p>{text}</p>{/if}
  {#if action}<a class="button primary" href={action.path}>{action.label}</a>{/if}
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
