<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import { follow } from '../../data/cove.svelte.ts';

  const { children }: LayoutProps = $props();

  $effect(() => follow({ topic: 'documents' }));
</script>

<div class="documents">{@render children()}</div>

<style>
  .documents {
    display: flex;
    flex-direction: column;
    height: calc(100dvh - var(--bar-height));
  }
</style>
