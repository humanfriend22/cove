<script lang="ts">
  import { Tabs } from 'bits-ui';
  import { blockNavigation } from 'sv-router';
  import { untrack } from 'svelte';
  import {
    COLUMNS,
    type Dashboard,
    type Layout,
    type LayoutName,
    type Place,
    type WidgetInfo,
    type WidgetTypes,
  } from '#protocol/browser.ts';
  import { request } from '../data/connection.svelte.ts';
  import { findFreePlace, listCards, minimumOf, readLayout, toCells } from '../data/layout.ts';
  import { dropEmpty, fillIn } from '../data/settings.ts';
  import { findWidget } from '../data/widgets.svelte.ts';
  import { router } from '../router.ts';
  import AddWidget from './AddWidget.svelte';
  import CardSettings from './CardSettings.svelte';
  import RightSidebar from './RightSidebar.svelte';
  import SwitchField from './SwitchField.svelte';

  interface Props {
    page: string;
    // The page's address
    path: string;
    draft: Dashboard;
    // The id of the chosen card
    selected: string | undefined;
    // The layout on the screen, and the one that belongs to this window
    name: LayoutName;
    fitting: LayoutName;
    isArranging: boolean;
    // Whether the panel fills the screen
    isCovering: boolean;
    onremove: (id: string) => void;
  }
  let {
    page,
    path,
    draft = $bindable(),
    selected = $bindable(),
    name = $bindable(),
    fitting,
    isArranging,
    isCovering,
    onremove,
  }: Props = $props();

  const start = untrack(() => JSON.stringify(draft));
  const isChanged = $derived(JSON.stringify(draft) !== start);
  const layout = $derived(readLayout(draft, name));
  const cards = $derived(listCards(draft, layout));
  const chosen = $derived(cards.find(({ id }) => id === selected));
  const isLost = $derived(!draft.widgets.some(({ id }) => id === selected));
  const hidden = $derived(cards.filter(({ id }) => layout[id]?.hidden));

  const LABELS = { desktop: 'Computer', tablet: 'Tablet', phone: 'Phone' };
  // Those of this window and smaller ones, since a larger one would not fit
  const choices = $derived(
    (Object.keys(LABELS) as LayoutName[]).filter(name => COLUMNS[name] <= COLUMNS[fitting]),
  );
  const isAutomatic = $derived(!draft.layouts[name]);

  // What the user arranged before turning Automatic on, so turning it off brings that back
  const arranged: Partial<Record<LayoutName, Layout>> = {};

  // Not in the automatic phone layout, where a card is as high as its content
  const sizeText = $derived.by(() => {
    const place = chosen && layout[chosen.id];
    if (!place || isCovering || (name === 'phone' && isAutomatic)) return;
    const min = minimumOf(chosen, name);
    const needs = min.w > 1 || min.h > 1 ? `, at least ${min.w} × ${min.h}` : '';
    return `${place.w} × ${place.h} cells${needs}`;
  });

  function setAutomatic(isAutomatic: boolean) {
    const { [name]: current, ...others } = draft.layouts;
    if (isAutomatic && current) arranged[name] = current;
    // Without the cards that were removed meanwhile
    const kept = Object.entries(arranged[name] ?? layout).filter(([id]) => id in layout);
    const layouts = isAutomatic ? others : { ...others, [name]: Object.fromEntries(kept) };
    draft = { ...draft, layouts: { desktop: draft.layouts.desktop, ...layouts } };
  }

  const nameOf = (info: WidgetInfo) => info.label ?? findWidget(info)?.widget.label ?? info.type;

  const BACK = {
    label: 'All widgets',
    phoneLabel: 'All widgets',
    onclick: () => (selected = undefined),
  };

  let isSaving = $state(false);
  let error = $state<string>();
  // Set by Cancel and Done, which are not asked about
  let isLeaving = false;

  $effect(() => {
    if (!isChanged) return;
    return blockNavigation({
      onNavigate: () => isLeaving || confirm('Leave without saving the layout?'),
      beforeUnload: () => false,
    });
  });

  function change(id: string, changes: Partial<WidgetInfo>) {
    const widgets = draft.widgets.map(info => (info.id === id ? { ...info, ...changes } : info));
    draft = { ...draft, widgets };
  }

  function add(plugin: string, { id: type, size, settings }: WidgetTypes['widgets'][number]) {
    // crypto.randomUUID only works over https
    const id = `w_${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16)}`;
    const info = { id, plugin, type, label: null, settings: dropEmpty(fillIn(settings, {})) };
    const desktop = readLayout(draft, 'desktop');
    const place = findFreePlace(toCells(size.default, 'desktop'), desktop, 'desktop');
    draft = {
      widgets: [...draft.widgets, info],
      // The others put it at the bottom by themselves
      layouts: { ...draft.layouts, desktop: { ...desktop, [id]: place } },
    };
    selected = id;
  }

  function setHidden(id: string, isHidden: boolean) {
    const { hidden: _, ...place } = layout[id]!;
    const changed: Place = isHidden ? { ...place, hidden: true } : place;
    draft = { ...draft, layouts: { ...draft.layouts, [name]: { ...layout, [id]: changed } } };
    selected = isHidden ? undefined : id;
  }

  // Where the user dragged the panel to. CSS keeps it inside the window
  let corner = $state<{ left: number; top: number }>();

  function dragPanel(event: PointerEvent & { currentTarget: HTMLElement }) {
    const panel = event.currentTarget;
    const target = event.target as Element;
    if (event.button !== 0 || !target.closest('header') || target.closest('button')) return;
    const { left, top } = panel.getBoundingClientRect();
    const [x, y] = [event.clientX - left, event.clientY - top];
    panel.setPointerCapture(event.pointerId);
    panel.onpointermove = ({ clientX, clientY }) => {
      corner = { left: clientX - x, top: clientY - y };
    };
    panel.onlostpointercapture = () => {
      panel.onpointermove = null;
    };
  }

  async function leave() {
    isLeaving = true;
    await router.navigate('/:page', { params: { page: path.slice(1) }, replace: true });
  }

  async function save() {
    isSaving = true;
    error = undefined;
    try {
      if (isChanged) await request('page.arrange', { id: page, ...draft });
      await leave();
    } catch (reason) {
      error = (reason as Error).message;
    }
    isSaving = false;
  }
</script>

{#snippet about()}
  <p>
    {#if isCovering}
      Moving cards needs a wider window.
    {:else if isAutomatic}
      Cove arranges this layout by itself, from the computer's.
    {:else}
      Click a card to set it up. Drag it to move it, or its corner to resize it.
    {/if}
  </p>
  {#if name !== 'desktop' && !isCovering}
    <SwitchField label="Automatic" bind:checked={() => isAutomatic, setAutomatic} />
  {/if}
{/snippet}

{#snippet footer()}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="buttons">
    <button type="button" onclick={leave}>Cancel</button>
    <button type="submit" onclick={save} disabled={isSaving}>Done</button>
  </div>
{/snippet}

<!-- Moving it is only for seeing what is behind it, so there are no keys for it -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="floating"
  style:--left={corner && `${corner.left}px`}
  style:--top={corner && `${corner.top}px`}
  onpointerdown={dragPanel}
>
  <RightSidebar
    title={chosen ? nameOf(chosen) : 'Add a widget'}
    {...chosen && { back: BACK }}
    {...sizeText && { subtitle: sizeText }}
    {footer}
  >
    {#key chosen?.id}
      <div class="body" style:--from={chosen ? '1rem' : '-1rem'}>
        {#if chosen}
          {#if !isLost}
            <CardSettings info={chosen} onchange={changes => change(chosen.id, changes)} />
          {/if}
          {#if !isAutomatic && !isLost}
            <button type="button" onclick={() => setHidden(chosen.id, true)}>
              Hide {name === 'desktop' ? 'card' : `on ${LABELS[name].toLowerCase()}`}
            </button>
          {/if}
          <button type="button" class="remove" onclick={() => onremove(chosen.id)}>
            Remove card
          </button>
        {:else}
          {#if choices.length > 1 && !isCovering}
            <Tabs.Root bind:value={() => name, value => (name = value as LayoutName)}>
              <Tabs.List
                aria-label="Layout"
                style="--count: {choices.length}; --index: {choices.indexOf(name)}"
              >
                {#each choices as choice (choice)}
                  <Tabs.Trigger value={choice}>{LABELS[choice]}</Tabs.Trigger>
                {/each}
              </Tabs.List>
              {#each choices as choice (choice)}
                <Tabs.Content value={choice}>
                  {#if choice === name}{@render about()}{/if}
                </Tabs.Content>
              {/each}
            </Tabs.Root>
          {:else}
            {@render about()}
          {/if}
          <AddWidget onadd={add} />
          {#if hidden.length && !isAutomatic}
            <h3>Hidden</h3>
            {#each hidden as info (info.id)}
              <div class="hidden">
                {nameOf(info)}
                <button type="button" onclick={() => setHidden(info.id, false)}>Show</button>
              </div>
            {/each}
          {/if}
        {/if}
      </div>
    {/key}
  </RightSidebar>
</div>

<style>
  @layer cove {
    /* On a phone the sidebar fills the screen by itself */
    @media (min-width: 48.01rem) {
      .floating {
        position: fixed;
        left: clamp(0px, var(--left, 100vw), 100vw - 23rem);
        top: clamp(0px, var(--top, 1rem), 100dvh - 4rem);
        display: flex;
        width: 22rem;
        max-height: calc(100dvh - 2rem);
        overflow: hidden;
        border: 1px solid var(--input);
        border-radius: var(--radius);
        box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
        animation: appear 180ms ease-out;
      }

      .floating > :global(aside) {
        width: 100%;
        border: 0;
      }

      .floating :global(aside > header) {
        cursor: move;
        touch-action: none;
        user-select: none;
      }
    }

    .body {
      display: flex;
      flex-direction: column;
      gap: 1.125rem;
      padding: 1rem;
      animation: slide-in 180ms ease-out;
    }

    @keyframes slide-in {
      from {
        opacity: 0;
        translate: var(--from);
      }
    }

    p,
    h3 {
      color: var(--muted-foreground);
    }

    h3 {
      margin-top: 0.5rem;
      font-size: 0.8125rem;
      font-weight: 500;
    }

    .hidden {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .error {
      margin-bottom: 0.75rem;
    }

    .error,
    .remove {
      color: var(--destructive);
    }

    .buttons {
      display: flex;
      gap: 0.5rem;
    }

    .buttons button {
      flex: 1;
      height: 2.25rem;
    }
  }
</style>
