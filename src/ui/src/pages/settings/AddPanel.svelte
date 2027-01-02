<script lang="ts">
  import type { Snippet } from 'svelte';
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { narrowScreen } from '../../data/utils.svelte.ts';

  interface Props {
    title: string;
    path: string;
    search: string;
    children: Snippet;
  }
  let { title, path, search = $bindable(), children }: Props = $props();
</script>

{#snippet header()}
  <input type="search" aria-label="Search" placeholder="Search" bind:value={search} />
{/snippet}

{#snippet cancel()}
  <a class="button" href={path}>Cancel</a>
{/snippet}

<!-- Beside the list there is nothing to cancel -->
<RightSidebar {title} {header} footer={narrowScreen.current ? cancel : undefined}>
  <div class="add-panel">{@render children()}</div>
</RightSidebar>

<style>
  input {
    width: 100%;
  }

  a {
    display: block;
  }
</style>
