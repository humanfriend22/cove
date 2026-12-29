<script lang="ts">
  interface Props {
    title: string;
    text?: string;
    // A link that looks like a filled button
    action?: { label: string; path: string };
  }
  const { title, text, action }: Props = $props();
</script>

<div>
  <h1>{title}</h1>
  {#if text}<p>{text}</p>{/if}
  {#if action}<a href={action.path}>{action.label}</a>{/if}
</div>

<style>
  @layer cove {
    div {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 1rem;
      text-align: center;
    }

    p {
      max-width: 24rem;
      margin-top: 0.375rem;
    }

    a {
      margin-top: 1.25rem;
      padding: 0.4375rem 0.9375rem;
      border-radius: var(--radius);
      background: var(--primary);
      color: var(--primary-foreground);
      font-weight: 600;
      text-decoration: none;
    }

    a:hover {
      filter: brightness(1.1);
    }
  }
</style>
