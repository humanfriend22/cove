<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import { tick } from 'svelte';
  import type { PageInfo } from '#protocol/browser.ts';
  import Empty from '../../components/Empty.svelte';
  import PageIcon from '../../components/PageIcon.svelte';
  import { cove, request } from '../../data/connection.svelte.ts';
  import ListAndPanel from './ListAndPanel.svelte';

  const { children, route }: LayoutProps = $props();

  const PATH = '/settings/pages';
  const shown = $derived(cove.pages.filter(({ inSidebar }) => inSidebar));
  const hidden = $derived(cove.pages.filter(({ inSidebar }) => !inSidebar));

  let dragged = $state<string>();
  // The order to go back to when a drag is cancelled
  let before: PageInfo[] = [];
  let error = $state<string>();

  // Only in this tab until it is saved, so the sidebar moves along
  function move(id: string, to: number) {
    const page = shown.find(page => page.id === id);
    if (!page || !shown[to]) return;
    const others = shown.filter(page => page.id !== id);
    cove.pages = [...others.slice(0, to), page, ...others.slice(to), ...hidden];
  }

  async function save(previous: PageInfo[]) {
    error = undefined;
    try {
      await request('page.order', { ids: shown.map(({ id }) => id) });
    } catch (reason) {
      cove.pages = previous;
      error = (reason as Error).message;
    }
  }

  function drop(event: DragEvent) {
    if (!dragged) return;
    event.preventDefault();
    dragged = undefined;
    void save(before);
  }

  // Comes after drop, and also when there was none
  function endDrag() {
    if (dragged) cove.pages = before;
    dragged = undefined;
  }

  async function moveWithKeys(event: KeyboardEvent, id: string, from: number) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!shown[from + step]) return;
    const link = event.currentTarget as HTMLElement;
    const previous = cove.pages;
    move(id, from + step);
    // Moving an element takes the focus away from it
    await tick();
    link.focus();
    await save(previous);
  }
</script>

{#snippet content({ label, icon, path }: PageInfo)}
  <span class="icon">
    <PageIcon {icon} {label} />
  </span>
  <strong>{label}</strong>
  <small>{path}</small>
{/snippet}

{#snippet list()}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if shown.length}
    <h2>In the sidebar. Drag to reorder.</h2>
    <ul ondragover={event => dragged && event.preventDefault()} ondrop={drop}>
      {#each shown as page, index (page.id)}
        <li
          class={{ dragged: dragged === page.id }}
          ondragover={() => dragged && dragged !== page.id && move(dragged, index)}
        >
          <a
            class="movable"
            href="{PATH}/{page.id}"
            draggable="true"
            aria-current={route.pathname === `${PATH}/${page.id}` ? 'page' : undefined}
            aria-keyshortcuts="ArrowUp ArrowDown"
            ondragstart={() => {
              before = cove.pages;
              dragged = page.id;
            }}
            ondragend={endDrag}
            onkeydown={event => moveWithKeys(event, page.id, index)}
          >
            {@render content(page)}
          </a>
        </li>
      {/each}
    </ul>
  {/if}
  {#if hidden.length}
    <h2>Not in the sidebar</h2>
    <ul>
      {#each hidden as page (page.id)}
        <li>
          <a
            href="{PATH}/{page.id}"
            aria-current={route.pathname === `${PATH}/${page.id}` ? 'page' : undefined}
          >
            {@render content(page)}
          </a>
        </li>
      {/each}
    </ul>
  {/if}
  {#if cove.loaded && !cove.pages.length}
    <Empty title="Cove has no pages yet" text="A page shows your widgets." />
  {/if}
{/snippet}

<ListAndPanel path={PATH} pathname={route.pathname} add="Add a page" {list} {children} />

<style>
  @layer cove {
    h2 {
      margin-bottom: 0.5rem;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
      font-weight: 500;
    }

    ul + h2 {
      margin-top: 1.5rem;
    }

    a {
      min-height: 3rem;
    }

    .movable {
      cursor: grab;
      /* Holding a link would open the phone's own menu */
      -webkit-touch-callout: none;
    }

    .dragged {
      opacity: 0.5;
    }

    .icon {
      flex: none;
      display: grid;
      place-items: center;
      width: 1.125rem;
      font-weight: 600;
    }

    strong {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .error {
      margin-bottom: 0.75rem;
      color: var(--destructive);
    }

    @media (max-width: 48rem) {
      small {
        display: none;
      }
    }
  }
</style>
