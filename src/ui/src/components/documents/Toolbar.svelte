<script lang="ts">
  import { DropdownMenu, mergeProps, Popover, Toolbar, Tooltip } from 'bits-ui';
  import type { DocumentOptions } from '#protocol/browser.ts';
  import { useEditorDerivedValue } from 'prosekit/svelte';
  import type { Transaction } from 'prosekit/pm/state';
  import { MediaQuery } from 'svelte/reactivity';
  import { addTable } from '../../data/blocks.ts';
  import {
    currentStyle,
    hasMark,
    setStyle,
    type Style,
    toggleList,
    toggleMark,
  } from '../../data/docsKeys.ts';
  import { isInTable } from '../../data/editing.ts';
  import { addLink, type DocumentEditor, isDocs, wrap } from '../../data/editor.ts';
  import { floating } from '../../data/floating.ts';
  import Icon from '../Icon.svelte';
  import DocumentSettings from './DocumentSettings.svelte';
  import LinkForm from './LinkForm.svelte';

  interface Props {
    editor: DocumentEditor;
    options: DocumentOptions;
    onoptions: (changes: Partial<DocumentOptions>) => void;
    isAdding: boolean;
  }
  let { editor, options, onoptions, isAdding = $bindable() }: Props = $props();

  const isPhone = new MediaQuery('max-width: 48rem');
  const isApple = /Mac|iPhone|iPad/.test(navigator.platform);
  const keys = (letters: string) => (isApple ? `⌘${letters}` : `Ctrl+${letters}`);

  // Bold has no icon in Lucide, so it is a letter
  const MARKS = [
    { mark: 'bold', label: 'Bold', icon: null, key: 'B' },
    { mark: 'italic', label: 'Italic', icon: 'italic', key: 'I' },
    { mark: 'underline', label: 'Underline', icon: 'underline', key: 'U' },
    { mark: 'strike', label: 'Strikethrough', icon: 'strikethrough', key: '' },
    { mark: 'code', label: 'Inline code', icon: 'code', key: 'E' },
  ] as const;

  const STYLES: { style: Style; label: string; icon: string; key: string }[] = [
    { style: 'text', label: 'Normal text', icon: 'pilcrow', key: '0' },
    { style: 'h1', label: 'Heading 1', icon: 'heading-1', key: '1' },
    { style: 'h2', label: 'Heading 2', icon: 'heading-2', key: '2' },
    { style: 'h3', label: 'Heading 3', icon: 'heading-3', key: '3' },
    { style: 'quote', label: 'Quote', icon: 'text-quote', key: '' },
    { style: 'code', label: 'Code', icon: 'square-code', key: '' },
  ];

  const LISTS = [
    { list: 'bullet', label: 'Bullet list', icon: 'list', key: '8' },
    { list: 'number', label: 'Numbered list', icon: 'list-ordered', key: '7' },
    { list: 'task', label: 'Checklist', icon: 'list-todo', key: '9' },
  ] as const;

  const TABLE = [
    { label: 'Row above', icon: 'arrow-up', command: 'addTableRowAbove' },
    { label: 'Row below', icon: 'arrow-down', command: 'addTableRowBelow' },
    { label: 'Column before', icon: 'arrow-left', command: 'addTableColumnBefore' },
    { label: 'Column after', icon: 'arrow-right', command: 'addTableColumnAfter' },
    { label: 'Delete row', icon: 'trash', command: 'deleteTableRow' },
    { label: 'Delete column', icon: 'trash', command: 'deleteTableColumn' },
    { label: 'Delete table', icon: 'trash', command: 'deleteTable' },
  ] as const;

  // From a store, since the editor knows nothing of Svelte's own state
  // svelte-ignore state_referenced_locally
  const inDocs = isDocs(editor.state);
  const now = useEditorDerivedValue((current: DocumentEditor) => ({
    ...(inDocs && currentStyle(current.state)),
    marks: inDocs ? MARKS.filter(({ mark }) => hasMark(current.state, mark)) : [],
    inTable: isInTable(current),
    canUndo: current.commands.undo.canExec(),
    canRedo: current.commands.redo.canExec(),
  }));

  function run(work: () => unknown) {
    work();
    editor.focus();
  }

  const change = (tr: Transaction | undefined) =>
    run(() => {
      if (tr) editor.view.dispatch(tr);
    });

  let isLinking = $state(false);
  const style = $derived(STYLES.find(({ style }) => style === $now.style));

  function openLinkForm(event: KeyboardEvent) {
    const isKey = event.key.toLowerCase() === 'k' && (isApple ? event.metaKey : event.ctrlKey);
    if (!inDocs || !isKey || !editor.view.hasFocus()) return;
    event.preventDefault();
    isLinking = true;
  }

  // On a phone, the keyboard covers the bottom of the page without changing its size. The button
  // to stop editing is above it too
  $effect(() => {
    const visible = window.visualViewport;
    if (!visible) return;
    const { style } = document.documentElement;
    const measure = () => {
      const covered = Math.max(0, window.innerHeight - visible.height - visible.offsetTop);
      style.setProperty('--covered', `${covered}px`);
    };
    measure();
    visible.addEventListener('resize', measure);
    visible.addEventListener('scroll', measure);
    return () => {
      style.removeProperty('--covered');
      visible.removeEventListener('resize', measure);
      visible.removeEventListener('scroll', measure);
    };
  });

  const place = floating({
    name: 'editor-toolbar',
    handle: '.grip',
    onPhone: 'docked',
    start: ({ width, height }, screen) => ({
      left: screen.width - width - 24,
      top: (screen.height - height) / 2,
    }),
  });
</script>

<svelte:window onkeydown={openLinkForm} />

{#snippet button(
  label: string,
  icon: string | null,
  onclick: (() => void) | undefined,
  options: { pressed?: boolean; disabled?: boolean; keys?: string } = {},
  more: Record<string, unknown> = {},
)}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Toolbar.Button
          {...mergeProps(props as typeof more, more, onclick ? { onclick } : {}) as object}
          aria-label={label}
          aria-pressed={options.pressed}
          disabled={options.disabled ?? false}
        >
          {#if icon}<Icon name={icon} />{:else}<strong>{label[0]}</strong>{/if}
        </Toolbar.Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content side="left" sideOffset={8}>
        {label}{#if options.keys}<kbd>{options.keys}</kbd>{/if}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/snippet}

<Tooltip.Provider delayDuration={300} disableHoverableContent>
  <!-- Pressing a button must not take the selection from the text -->
  <Toolbar.Root
    class="editor-toolbar popup"
    orientation="vertical"
    aria-label="Formatting"
    onmousedown={event => event.preventDefault()}
    {@attach place}
  >
    <div class="grip" aria-hidden="true"><Icon name="grip-horizontal" size={16} /></div>
    {@render button('Add a widget', 'layout-grid', () => (isAdding = !isAdding), {
      pressed: isAdding,
    })}
    {#if $now.inTable}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            {@render button(
              'Change the table',
              'table',
              undefined,
              {},
              props as Record<string, unknown>,
            )}
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <!-- The menu would give the focus back to its button -->
          <DropdownMenu.Content
            side="left"
            align="start"
            sideOffset={8}
            onCloseAutoFocus={event => {
              event.preventDefault();
              editor.focus();
            }}
          >
            {#each TABLE as { label, icon, command } (command)}
              <DropdownMenu.Item
                class={icon === 'trash' ? 'danger' : ''}
                onSelect={() => editor.commands[command]()}
              >
                <Icon name={icon} size={16} />
                {label}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    {:else}
      {@render button('Add a table', 'table', () => change(addTable(editor.state)))}
    {/if}

    <hr />
    {#if inDocs}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            {@render button(
              `Text style: ${style?.label ?? 'Heading'}`,
              style?.icon ?? 'heading',
              undefined,
              {},
              props as Record<string, unknown>,
            )}
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side="left"
            align="start"
            sideOffset={8}
            onCloseAutoFocus={event => {
              event.preventDefault();
              editor.focus();
            }}
          >
            {#each STYLES as { style, label, icon, key } (style)}
              <DropdownMenu.Item onSelect={() => change(setStyle(editor.state, style))}>
                <Icon name={icon} size={16} />
                {label}
                {#if key}<kbd>{isApple ? `⌥⌘${key}` : `Ctrl+Alt+${key}`}</kbd>{/if}
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {#each LISTS as { list, label, icon, key } (list)}
        {@render button(label, icon, () => change(toggleList(editor.state, list)), {
          pressed: $now.list === list,
          keys: isApple ? `⇧⌘${key}` : `Ctrl+Shift+${key}`,
        })}
      {/each}
      <hr />
    {/if}
    {#each MARKS as { mark, label, icon, key } (mark)}
      {@render button(
        label,
        icon,
        () => change(inDocs ? toggleMark(editor.state, mark) : wrap(editor.state, mark)),
        {
          keys: key && keys(key),
          ...(inDocs && { pressed: $now.marks.some(other => other.mark === mark) }),
        },
      )}
    {/each}
    {#if inDocs}
      <Popover.Root bind:open={isLinking}>
        <Popover.Trigger>
          {#snippet child({ props })}
            {@render button(
              'Link',
              'link',
              undefined,
              { keys: keys('K') },
              props as Record<string, unknown>,
            )}
          {/snippet}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            class="popup link-form"
            side={isPhone.current ? 'top' : 'left'}
            align="center"
            sideOffset={8}
            collisionPadding={8}
            onCloseAutoFocus={event => {
              event.preventDefault();
              editor.focus();
            }}
          >
            <LinkForm {editor} onclose={() => (isLinking = false)} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    {:else}
      {@render button('Link', 'link', () => change(addLink(editor.state)), { keys: keys('K') })}
    {/if}

    <hr />
    {@render button('Undo', 'undo-2', () => run(() => editor.commands.undo()), {
      disabled: !$now.canUndo,
      keys: keys('Z'),
    })}
    {@render button('Redo', 'redo-2', () => run(() => editor.commands.redo()), {
      disabled: !$now.canRedo,
      keys: isApple ? '⇧⌘Z' : 'Ctrl+Shift+Z',
    })}

    <hr />
    <Popover.Root>
      <Popover.Trigger>
        {#snippet child({ props })}
          {@render button(
            'Document settings',
            'settings',
            undefined,
            {},
            props as Record<string, unknown>,
          )}
        {/snippet}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          class="popup document-settings"
          side={isPhone.current ? 'top' : 'left'}
          align="end"
          sideOffset={8}
          collisionPadding={8}
        >
          <DocumentSettings {options} onchange={onoptions} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </Toolbar.Root>
</Tooltip.Provider>

<style>
  :global(.editor-toolbar) {
    position: fixed;
    z-index: 1;
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 2rem);
    overflow: auto;
  }

  .grip {
    flex: none;
    display: grid;
    place-items: center;
    cursor: move;
    touch-action: none;
  }

  hr {
    flex: none;
    align-self: stretch;
    margin: 0;
    border-width: 1px 0 0 1px;
  }

  @media (max-width: 48rem) {
    :global(.editor-toolbar) {
      inset: auto 0 var(--covered, 0px);
      flex-direction: row;
    }

    .grip {
      display: none;
    }
  }
</style>
