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

<div class="field">
  <label for={id}>
    {label}{#if optional}<span class="muted">{' (optional)'}</span>{/if}
  </label>
  {@render children()}
  {#if hint}<p class="muted small">{hint}</p>{/if}
</div>

<style>
  label {
    display: block;
  }

  .field > :global(input) {
    width: 100%;
  }
</style>
