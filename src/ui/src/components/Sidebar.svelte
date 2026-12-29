<script lang="ts">
  import { ContextMenu, Tooltip } from 'bits-ui';
  import Icon from './Icon.svelte';
  import PageIcon from './PageIcon.svelte';
  import { cove } from '../data/connection.svelte.ts';
  import { findWorstProblem } from '../data/problems.ts';

  const { pathname }: { pathname: string } = $props();

  const STORAGE_KEY = 'sidebar-expanded';
  let expanded = $state(localStorage.getItem(STORAGE_KEY) === 'true');

  const pages = $derived(cove.pages.filter(({ inSidebar }) => inSidebar));
  const problem = $derived(findWorstProblem(cove.services));

  const isCurrent = (path: string) => pathname === path || pathname.startsWith(`${path}/`);

  function toggle() {
    expanded = !expanded;
    localStorage.setItem(STORAGE_KEY, String(expanded));
  }
</script>

{#snippet link(
  path: string,
  label: string,
  icon: string | null,
  isProblem = false,
  trigger: Record<string, unknown> = {},
)}
  <a
    {...trigger}
    type={undefined}
    tabindex={0}
    href={path}
    class={['item', { problem: isProblem }]}
    aria-label={label}
    aria-current={!isProblem && isCurrent(path) ? 'page' : undefined}
  >
    <span class="icon">
      <PageIcon {icon} {label} />
    </span>
    <span class="label">{label}</span>
  </a>
{/snippet}

<nav class={{ expanded }} aria-label="Pages">
  <button
    class="item toggle"
    onclick={toggle}
    aria-label={expanded ? 'Hide page names' : 'Show page names'}
  >
    <span class="icon"><Icon name="panel-left" /></span>
  </button>
  <div class="pages">
    {#each pages as page (page.id)}
      <ContextMenu.Root>
        <ContextMenu.Trigger>
          {#snippet child({ props })}
            {@render link(page.path, page.label, page.icon, false, props)}
          {/snippet}
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content aria-label={page.label}>
            <p>{page.label}</p>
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
                  Name, icon and address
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
  {@render link('/collections', 'Collections', 'database')}
  {@render link('/settings', 'Settings', 'sliders-horizontal')}
</nav>

<style>
  @layer cove {
    nav {
      position: sticky;
      top: 0;
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      box-sizing: content-box;
      width: 2.5rem;
      height: calc(100dvh - 1rem);
      padding: 0.5rem;
      border-right: 1px solid var(--border);
      transition: width 180ms ease-out;
    }

    nav.expanded {
      width: 12.5rem;
    }

    .pages {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      overflow-y: auto;
      scrollbar-width: none;
    }

    .item {
      flex: none;
      display: flex;
      align-items: center;
      width: 100%;
      height: 2.5rem;
      overflow: hidden;
      padding: 0;
      border: 0;
      border-radius: var(--radius);
      color: var(--muted-foreground);
      text-decoration: none;
      /* Holding a page opens Cove's menu, not the phone's */
      -webkit-touch-callout: none;
    }

    .toggle {
      width: 2.5rem;
    }

    .item:hover {
      background: var(--secondary);
      color: var(--heading);
    }

    /* Inside, or the scrolling list would cut it off */
    .item:focus-visible {
      outline-offset: -2px;
    }

    .item[aria-current] {
      background: var(--accent);
      color: var(--accent-foreground);
    }

    .problem,
    .problem:hover {
      color: var(--warning);
    }

    .icon {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.5rem;
      font-weight: 600;
    }

    p {
      padding: 0.5rem 0.75rem 0.25rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    .label {
      overflow: hidden;
      padding-right: 0.75rem;
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0;
      transition: opacity 180ms;
    }

    .expanded .label {
      opacity: 1;
    }
  }
</style>
