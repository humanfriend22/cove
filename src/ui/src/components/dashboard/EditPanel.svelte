<script lang="ts">
  import { Tabs } from 'bits-ui';
  import { blockNavigation } from 'sv-router';
  import { untrack } from 'svelte';
  import {
    COLUMNS,
    type Dashboard,
    type Layout,
    type LayoutName,
    type WidgetPlacement,
    type WidgetInfo,
    type WidgetTypes,
  } from '#protocol/browser.ts';
  import { request } from '../../data/cove.svelte.ts';
  import { findFreePlace, listCards, minimumOf, readLayout, toCells } from '../../data/layout.ts';
  import { floating } from '../../data/floating.ts';
  import { createWidget } from '../../data/settings.ts';
  import { Task } from '../../data/task.svelte.ts';
  import { nameOf } from '../../data/widgets.svelte.ts';
  import { router } from '../../router.ts';
  import AddWidget from './AddWidget.svelte';
  import CardSettings from './CardSettings.svelte';
  import RightSidebar from '../RightSidebar.svelte';
  import SwitchField from '../SwitchField.svelte';

  interface Props {
    page: string;
    // The page's address
    path: string;
    draft: Dashboard;
    // The id of the chosen card
    selected: string | undefined;
    // The layout on the screen, and the one that belongs to this window
    layoutName: LayoutName;
    realLayoutName: LayoutName;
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
    layoutName = $bindable(),
    realLayoutName,
    isArranging,
    isCovering,
    onremove,
  }: Props = $props();

  const saved = untrack(() => JSON.stringify(draft));
  const isChanged = $derived(JSON.stringify(draft) !== saved);
  const layout = $derived(readLayout(draft, layoutName));
  const cards = $derived(listCards(draft, layout));
  const chosen = $derived(cards.find(({ id }) => id === selected));
  const isLost = $derived(!draft.widgets.some(({ id }) => id === selected));
  const hidden = $derived(cards.filter(({ id }) => layout[id]?.hidden));

  // Only a card that is alone can fill the page
  const isAlone = $derived(cards.length - hidden.length === 1);
  const isFilled = $derived(isAlone && cards.some(({ id }) => layout[id]?.fill));

  const LABELS = { desktop: 'Computer', tablet: 'Tablet', phone: 'Phone' };
  // Those of this window and smaller ones, since a larger one would not fit
  const choices = $derived(
    (Object.keys(LABELS) as LayoutName[]).filter(name => COLUMNS[name] <= COLUMNS[realLayoutName]),
  );
  const isAutomatic = $derived(!draft.layouts[layoutName]);

  // What the user arranged before turning Automatic on, so turning it off brings that back
  const arranged: Partial<Record<LayoutName, Layout>> = {};

  // Not in the automatic phone layout, where a card is as high as its content
  const sizeText = $derived.by(() => {
    const place = chosen && layout[chosen.id];
    if (!place || isCovering || isFilled || (layoutName === 'phone' && isAutomatic)) return;
    const min = minimumOf(chosen, layoutName);
    const needs = min.w > 1 || min.h > 1 ? `, at least ${min.w} × ${min.h}` : '';
    return `${place.w} × ${place.h} cells${needs}`;
  });

  function setAutomatic(isAutomatic: boolean) {
    const { [layoutName]: current, ...others } = draft.layouts;
    if (isAutomatic && current) arranged[layoutName] = current;
    // Without the cards that were removed meanwhile
    const kept = Object.entries(arranged[layoutName] ?? layout).filter(([id]) => id in layout);
    const layouts = isAutomatic ? others : { ...others, [layoutName]: Object.fromEntries(kept) };
    draft = { ...draft, layouts: { desktop: draft.layouts.desktop, ...layouts } };
  }

  const BACK = {
    label: 'All widgets',
    phoneLabel: 'All widgets',
    onclick: () => (selected = undefined),
  };

  const task = new Task();
  // Set by Cancel and Done, which are not asked about
  let isLeaving = false;

  $effect(() => {
    if (!isChanged) return;
    return blockNavigation({
      onNavigate: () => isLeaving || confirm('Leave without saving the layout?'),
      beforeUnload: () => false,
    });
  });

  function changeWidget(id: string, changes: Partial<WidgetInfo>) {
    const widgets = draft.widgets.map(info => (info.id === id ? { ...info, ...changes } : info));
    draft = { ...draft, widgets };
  }

  function addWidget(plugin: string | null, widget: WidgetTypes['widgets'][number]) {
    const info = createWidget(plugin, widget);
    const { id } = info;
    const desktop = readLayout(draft, 'desktop');
    const place = findFreePlace(toCells(widget.size.default, 'desktop'), desktop, 'desktop');
    draft = {
      widgets: [...draft.widgets, info],
      // The others put it at the bottom by themselves
      layouts: { ...draft.layouts, desktop: { ...desktop, [id]: place } },
    };
    selected = id;
  }

  // One that is off is left out
  function setPlacementOption(id: string, option: 'hidden' | 'fill', isOn: boolean) {
    const { [option]: _, ...place } = layout[id]!;
    const changed: WidgetPlacement = isOn ? { ...place, [option]: true } : place;
    draft = { ...draft, layouts: { ...draft.layouts, [layoutName]: { ...layout, [id]: changed } } };
  }

  function hideCard(id: string) {
    setPlacementOption(id, 'hidden', true);
    selected = undefined;
  }

  function showCard(id: string) {
    setPlacementOption(id, 'hidden', false);
    selected = id;
  }

  const placePanel = floating({
    handle: 'header',
    canHang: true,
    onPhone: 'cover',
    start: ({ width }, screen) => ({ left: screen.width - width - 16, top: 16 }),
  });

  async function leaveEditMode() {
    isLeaving = true;
    await router.navigate('/:page', { params: { page: path.slice(1) }, replace: true });
  }

  const saveLayout = () =>
    task.run(async () => {
      if (isChanged) await request('page.arrange', { id: page, ...draft });
      await leaveEditMode();
    });
</script>

{#snippet layoutHelp()}
  <p class="muted">
    {#if isCovering}
      Moving cards needs a wider window.
    {:else if isAutomatic}
      Cove arranges this layout by itself, from the computer's.
    {:else if isFilled}
      The card fills the page. Click it to change that.
    {:else}
      Click a card to set it up. Drag it to move it, or its corner to resize it.
    {/if}
  </p>
  {#if layoutName !== 'desktop' && !isCovering}
    <SwitchField label="Automatic" bind:checked={() => isAutomatic, setAutomatic} />
  {/if}
{/snippet}

{#snippet footer()}
  {#if task.error}<p class="error" role="alert">{task.error}</p>{/if}
  <div class="actions stretch">
    <button type="button" onclick={leaveEditMode}>Cancel</button>
    <button type="submit" onclick={saveLayout} disabled={task.isBusy}>Done</button>
  </div>
{/snippet}

<div class="floating" {@attach placePanel}>
  <RightSidebar
    title={chosen ? nameOf(chosen) : 'Add a widget'}
    {...chosen && { back: BACK }}
    {...sizeText && { subtitle: sizeText }}
    {footer}
  >
    {#key chosen?.id}
      <div class="panel-body" style:--from={chosen ? '1rem' : '-1rem'}>
        {#if chosen}
          {#if !isLost}
            <CardSettings info={chosen} onchange={changes => changeWidget(chosen.id, changes)} />
          {/if}
          {#if !isAutomatic && !isLost && isAlone}
            <SwitchField
              label="Fill the page"
              bind:checked={() => isFilled, isOn => setPlacementOption(chosen.id, 'fill', isOn)}
            />
          {/if}
          {#if !isAutomatic && !isLost}
            <button type="button" onclick={() => hideCard(chosen.id)}>
              Hide {layoutName === 'desktop' ? 'card' : `on ${LABELS[layoutName].toLowerCase()}`}
            </button>
          {/if}
          <button type="button" class="danger" onclick={() => onremove(chosen.id)}>Remove card</button>
        {:else}
          {#if choices.length > 1 && !isCovering}
            <Tabs.Root bind:value={() => layoutName, value => (layoutName = value as LayoutName)}>
              <Tabs.List aria-label="Layout" style="--count: {choices.length}; --index: {choices.indexOf(layoutName)}">
                {#each choices as choice (choice)}
                  <Tabs.Trigger value={choice}>{LABELS[choice]}</Tabs.Trigger>
                {/each}
              </Tabs.List>
              {#each choices as choice (choice)}
                <Tabs.Content value={choice}>
                  {#if choice === layoutName}{@render layoutHelp()}{/if}
                </Tabs.Content>
              {/each}
            </Tabs.Root>
          {:else}
            {@render layoutHelp()}
          {/if}
          <AddWidget onadd={addWidget} />
          {#if hidden.length && !isAutomatic}
            <h3 class="subheading">Hidden</h3>
            {#each hidden as info (info.id)}
              <div class="hidden">
                {nameOf(info)}
                <button type="button" onclick={() => showCard(info.id)}>Show</button>
              </div>
            {/each}
          {/if}
        {/if}
      </div>
    {/key}
  </RightSidebar>
</div>

<style>
  .panel-body {
    display: flex;
    flex-direction: column;
  }

  .hidden {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
</style>
