<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import Notice from './components/Notice.svelte';
  import Sidebar from './components/Sidebar.svelte';

  const { children, route }: LayoutProps = $props();
</script>

<div>
  <Sidebar pathname={route.pathname} />
  <!-- Fades in when another page, or Settings, is opened -->
  {#key route.pathname.split('/')[1]}
    <main>{@render children()}</main>
  {/key}
  <Notice />
</div>

<style>
  @layer cove {
    div {
      display: flex;
    }

    main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 100dvh;
      animation: fade-in 180ms ease-out;
    }
  }
</style>
