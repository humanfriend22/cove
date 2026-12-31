<script lang="ts">
  import type { Snippet } from 'svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { narrowScreen } from '../../data/narrowScreen.ts';

  interface Props {
    title: string;
    // The address of the list
    path: string;
    header?: Snippet;
    children: Snippet;
  }
  const { title, path, header, children }: Props = $props();
</script>

{#snippet cancel()}
  <a class="button" href={path}>Cancel</a>
{/snippet}

<!-- Beside the list there is nothing to cancel -->
<RightSidebar {title} {...header ? { header } : {}} footer={narrowScreen.current ? cancel : undefined}>
  <div class="add-panel">{@render children()}</div>
</RightSidebar>

<style>
  a {
    display: block;
  }
</style>
