<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import ConnectionStatus from './ConnectionStatus.svelte';
  import Icon from './Icon.svelte';
  import PageContextMenu from './page/PageContextMenu.svelte';
  import { cove } from '../data/cove.svelte.ts';
  import { listUpdates } from '../data/plugins.svelte.ts';
  import { findWorstProblem } from '../data/problems.ts';

  interface Props {
    pathname: string;
    // In the phone's menu, where names always show
    inMenu?: boolean;
  }
  const { pathname, inMenu = false }: Props = $props();

  interface Link {
    path: string;
    label: string;
    icon: string | null;
    isWarning?: boolean;
    hasDot?: boolean;
    // From Bits UI, for a menu or tooltip
    props?: Record<string, unknown>;
  }

  const STORAGE_KEY = 'sidebar-expanded';
  let expanded = $state(localStorage.getItem(STORAGE_KEY) === 'true');

  const pages = $derived(cove.pages.filter(({ inSidebar }) => inSidebar));
  const problem = $derived(findWorstProblem(cove.services));

  const isCurrent = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  function toggleExpanded() {
    expanded = !expanded;
    localStorage.setItem(STORAGE_KEY, String(expanded));
  }

  // Lifting the finger after holding a page clicks it, which would close the menu just opened
  function keepMenuOpen(event: MouseEvent) {
    const link = (event.target as Element).closest('a');
    if (link?.matches('[data-context-menu-trigger][data-state="open"]')) event.preventDefault();
  }
</script>

{#snippet link({ path, label, icon, isWarning = false, hasDot = false, props = {} }: Link)}
  <a
    {...props}
    type={undefined}
    tabindex={0}
    href={path}
    data-preload="viewport"
    class={{ warning: isWarning }}
    aria-label={label}
    aria-current={!isWarning && isCurrent(path) ? 'page' : undefined}
  >
    <span class="icon">
      <Icon name={icon} {label} />
      {#if hasDot}<span class="dot"></span>{/if}
    </span>
    <span class="label">{label}</span>
  </a>
{/snippet}

<nav
  class={['sidebar', { expanded: expanded || inMenu, 'in-menu': inMenu }]}
  aria-label="Pages"
  onclickcapture={keepMenuOpen}
>
  {#if !inMenu}
    <header>
      <button onclick={toggleExpanded} aria-label={expanded ? 'Hide page names' : 'Show page names'}>
        <span class="icon">
          <Icon name="panel-left" />
          {#if !expanded && cove.connected !== undefined}
            <span class={['dot', cove.connected ? 'connected' : 'lost']}></span>
          {/if}
        </span>
      </button>
      <ConnectionStatus />
    </header>
  {/if}
  <div>
    {#each pages as page (page.id)}
      <PageContextMenu {page}>
        {#snippet children(props)}
          {@render link({ path: page.path, label: page.label, icon: page.icon, props })}
        {/snippet}
      </PageContextMenu>
    {/each}
  </div>
  {#if problem}
    <Tooltip.Provider delayDuration={300}>
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            {@render link({
              path: problem.path,
              label: problem.text,
              icon: 'triangle-exclamation-point',
              isWarning: true,
              props,
            })}
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="right" sideOffset={8}>{problem.text}</Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  {/if}
  {@render link({ path: '/cove/collections', label: 'Collections', icon: 'database' })}
  {const hasUpdates = $derived(listUpdates().length > 0)}
  {@render link({
    path: '/cove/settings',
    label: hasUpdates ? 'Settings, plugins can be updated' : 'Settings',
    icon: 'sliders-horizontal',
    hasDot: hasUpdates,
  })}
</nav>

<style>
  .sidebar {
    position: sticky;
    top: 0;
    flex: none;
    display: flex;
    flex-direction: column;
    box-sizing: content-box;
    width: 2.5rem;
    height: calc(100dvh - 1rem);
  }

  .expanded {
    width: 12.5rem;
  }

  .sidebar > div {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    scrollbar-width: none;
  }

  .sidebar a,
  .sidebar button {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0;
    width: 100%;
    height: 2.5rem;
    overflow: hidden;
    /* Holding a page opens Cove's menu, not the phone's */
    -webkit-touch-callout: none;
  }

  /* Cuts off the connection's status until there is room for it */
  header {
    flex: none;
    display: flex;
    justify-content: space-between;
    overflow: hidden;
  }

  .sidebar header button {
    width: 2.5rem;
  }

  .icon {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 2.5rem;
  }

  .dot {
    position: absolute;
    top: 0.125rem;
    right: 0.5rem;
    width: 0.4375rem;
    height: 0.4375rem;
  }

  header .dot {
    top: -0.0625rem;
    right: 0.625rem;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0;
  }

  .expanded .label {
    opacity: 1;
  }

  .in-menu {
    position: static;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
  }

  .in-menu a {
    height: 3rem;
  }
</style>
