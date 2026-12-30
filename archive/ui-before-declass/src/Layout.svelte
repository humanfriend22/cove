<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import Notice from './components/Notice.svelte';
  import Sidebar from './components/Sidebar.svelte';

  const { children, route }: LayoutProps = $props();
</script>

<div class="shell">
  <Sidebar pathname={route.pathname} />
  {#key route.pathname.split('/')[1]}
    <main>{@render children()}</main>
  {/key}
  <Notice />
</div>

<style>
  .shell {
    display: flex;
  }

  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 100dvh;
  }
</style>
