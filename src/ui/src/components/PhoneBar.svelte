<script lang="ts">
  import { Dialog } from 'bits-ui';
  import ConnectionStatus from './ConnectionStatus.svelte';
  import Icon from './Icon.svelte';
  import Sidebar from './Sidebar.svelte';
  import { cove } from '../data/cove.svelte.ts';
  import { narrowScreen } from '../data/utils.svelte.ts';
  import { findWorstProblem } from '../data/problems.ts';

  interface Props {
    pathname: string;
    // Changes when only ?edit does, which also closes the menu
    search: Record<string, unknown>;
  }
  const { pathname, search }: Props = $props();

  // The first one that the address is in counts
  const SECTIONS = [
    { path: '/cove/collections', title: 'Collections' },
    { path: '/cove/settings/pages', title: 'Pages' },
    { path: '/cove/settings/theme', title: 'Theme' },
    { path: '/cove/settings/secrets', title: 'Secrets' },
    { path: '/cove/settings/plugins', title: 'Plugins' },
    { path: '/cove/settings/services', title: 'Services' },
    { path: '/cove/settings', title: 'Settings' },
  ];
  const section = $derived(SECTIONS.find(({ path }) => `${pathname}/`.startsWith(`${path}/`)));
  const page = $derived(cove.pages.find(({ path }) => path === pathname));
  const title = $derived(section?.title ?? page?.label ?? 'Cove');
  const problem = $derived(findWorstProblem(cove.services));

  let isOpen = $state(false);

  $effect(() => {
    void [pathname, JSON.stringify(search), narrowScreen.current];
    isOpen = false;
  });
</script>

<header class="phone-bar">
  <h1>{title}</h1>
  <ConnectionStatus />
  <Dialog.Root bind:open={isOpen}>
    <Dialog.Trigger aria-label={problem ? `Menu. ${problem.text}` : 'Menu'}>
      <Icon name="menu" />
      {#if problem}<span class="dot"></span>{/if}
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay class="menu-overlay" />
      <Dialog.Content class="menu" aria-describedby={undefined}>
        <Dialog.Title class="visually-hidden">Menu</Dialog.Title>
        <!-- A link to where one already is changes nothing, so the click closes the menu too -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          onclick={({ target, defaultPrevented }) => {
            if (!defaultPrevented && (target as Element).closest('a')) isOpen = false;
          }}
        >
          <Sidebar {pathname} inMenu />
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
</header>

<style>
  .phone-bar {
    display: none;
  }

  @media (max-width: 48rem) {
    .phone-bar {
      position: sticky;
      top: 0;
      z-index: 1;
      flex: none;
      display: flex;
      align-items: center;
      height: var(--bar-height);
    }
  }

  .phone-bar :global(button) {
    position: relative;
    width: 2.75rem;
    height: 2.75rem;
  }

  .dot {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    width: 0.5rem;
    height: 0.5rem;
  }

  h1 {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Below the menu that holding a page opens, which comes later in the body */
  :global(.menu-overlay) {
    position: fixed;
    inset: 0;
    z-index: 2;
  }

  :global(.menu) {
    position: fixed;
    inset: 0 0 0 auto;
    z-index: 2;
    display: flex;
    flex-direction: column;
    width: min(18.75rem, 85vw);
  }

  :global(.menu > div) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  :global(.visually-hidden) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
