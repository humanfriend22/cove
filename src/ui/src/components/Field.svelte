<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    // The id of the input
    for: string;
    label: string;
    optional?: boolean | undefined;
    hint?: string;
    children: Snippet;
  }
  const { for: id, label, optional, hint, children }: Props = $props();
</script>

<div>
  <label for={id}>
    {label}{#if optional}<span>{' (optional)'}</span>{/if}
  </label>
  {@render children()}
  {#if hint}<p>{hint}</p>{/if}
</div>

<style>
  @layer cove {
    label {
      display: block;
      margin-bottom: 0.375rem;
      color: var(--heading);
      font-weight: 500;
    }

    /* Authors often leave the label out, and then it is the setting's name */
    label::first-letter {
      text-transform: uppercase;
    }

    span {
      color: var(--muted-foreground);
      font-weight: 400;
    }

    p {
      margin-top: 0.375rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    div > :global(input) {
      width: 100%;
      color: var(--heading);
    }
  }
</style>
