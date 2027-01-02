<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    // The id of the input. Left out for a list, which has several
    for?: string | undefined;
    // Left out when what is above the input says it already
    label?: string | undefined;
    optional?: boolean | undefined;
    hint?: string;
    children: Snippet;
  }
  const { for: id, label, optional, hint, children }: Props = $props();
</script>

<div class="field">
  {#if label}
    <label for={id}>
      {label}{#if optional}<span class="muted">{' (optional)'}</span>{/if}
    </label>
  {/if}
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
