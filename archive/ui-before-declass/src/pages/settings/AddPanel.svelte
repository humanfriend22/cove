<script lang="ts">
  import type { Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import RightSidebar from '../../components/RightSidebar.svelte';

  interface Props {
    title: string;
    // The address of the list
    path: string;
    header?: Snippet;
    children: Snippet;
  }
  const { title, path, header, children }: Props = $props();

  // Beside the list there is nothing to cancel
  const phone = new MediaQuery('max-width: 48rem');
</script>

{#snippet cancel()}
  <a class="button cancel" href={path}>Cancel</a>
{/snippet}

<RightSidebar {title} {...header ? { header } : {}} footer={phone.current ? cancel : undefined}>
  <div class="add-panel">{@render children()}</div>
</RightSidebar>

<style>
  .cancel {
    display: block;
  }
</style>
