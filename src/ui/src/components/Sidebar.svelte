<script lang="ts">
  import { ContextMenu, Tooltip } from 'bits-ui';
  import Icon from './Icon.svelte';
  import { cove } from '../data/cove.svelte.ts';
  import { findWorstProblem } from '../data/problems.ts';

  interface Props {
    pathname: string;
    // In the phone's menu, where names always show
    inMenu?: boolean;
  }
  const { pathname, inMenu = false }: Props = $props();

  const STORAGE_KEY = 'sidebar-expanded';
  let expanded = $state(localStorage.getItem(STORAGE_KEY) === 'true');

  const pages = $derived(cove.pages.filter(({ inSidebar }) => inSidebar));
  const problem = $derived(findWorstProblem(cove.services));

  const isCurrent = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  function toggle() {
    expanded = !expanded;
    localStorage.setItem(STORAGE_KEY, String(expanded));
  }

  // Lifting the finger after holding a page clicks it, which would close the menu just opened
  function keepMenuOpen(event: MouseEvent) {
    const link = (event.target as Element).closest('a');
    if (link?.matches('[data-context-menu-trigger][data-state="open"]')) event.preventDefault();
  }
</script>

{#snippet link(
  path: string,
  label: string,
  icon: string | null,
  warning = false,
  props: Record<string, unknown> = {},
)}
  <a
    {...props}
    type={undefined}
    tabindex={0}
    href={path}
    data-preload="viewport"
    class={{ warning }}
    aria-label={label}
    aria-current={!warning && isCurrent(path) ? 'page' : undefined}
  >
    <span class="icon">
      <Icon name={icon} {label} />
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
    <button onclick={toggle} aria-label={expanded ? 'Hide page names' : 'Show page names'}>
      <span class="icon"><Icon name="panel-left" /></span>
    </button>
  {/if}
  <div>
    {#each pages as page (page.id)}
      <ContextMenu.Root>
        <ContextMenu.Trigger>
          {#snippet child({ props })}
            {@render link(page.path, page.label, page.icon, false, props)}
          {/snippet}
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content aria-label={page.label}>
            <ContextMenu.Item>
              {#snippet child({ props })}
                <a {...props} href="{page.path}?edit">
                  <Icon name="layout-dashboard" size={16} />
                  Edit layout
                </a>
              {/snippet}
            </ContextMenu.Item>
            <ContextMenu.Item>
              {#snippet child({ props })}
                <a {...props} href="/settings/pages/{page.id}">
                  <Icon name="sliders-horizontal" size={16} />
                  Settings
                </a>
              {/snippet}
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    {/each}
  </div>
  {#if problem}
    <Tooltip.Provider delayDuration={300}>
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            {@render link(problem.path, problem.text, 'triangle-exclamation-point', true, props)}
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="right" sideOffset={8}>{problem.text}</Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  {/if}
  {@render link('/documents', 'Documents', 'file-text')}
  {@render link('/collections', 'Collections', 'database')}
  {@render link('/settings', 'Settings', 'sliders-horizontal')}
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

  .sidebar > button {
    width: 2.5rem;
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.5rem;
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
