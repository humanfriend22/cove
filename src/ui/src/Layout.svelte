<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import Notice from './components/Notice.svelte';
  import PhoneBar from './components/PhoneBar.svelte';
  import Sidebar from './components/Sidebar.svelte';

  const { children, route }: LayoutProps = $props();
</script>

<div class="shell">
  <Sidebar pathname={route.pathname} />
  <PhoneBar pathname={route.pathname} search={route.search} />
  <main>{@render children()}</main>
  <Notice />
</div>

<style>
  .shell {
    --bar-height: 0px;
    display: flex;
  }

  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: calc(100dvh - var(--bar-height));
  }

  @media (max-width: 48rem) {
    .shell {
      --bar-height: 3.25rem;
      flex-direction: column;
    }

    .shell > :global(.sidebar) {
      display: none;
    }
  }
</style>
