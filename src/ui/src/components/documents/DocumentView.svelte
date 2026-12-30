<script module lang="ts">
  // What is still being saved of documents that were just closed
  const closing = new Map<string, Promise<void>>();
</script>

<script lang="ts">
  import { defineDocChangeHandler } from 'prosekit/core';
  import { onMount, untrack } from 'svelte';
  import type {
    DocumentData,
    DocumentInfo,
    DocumentMode,
    DocumentOptions,
  } from '#protocol/browser.ts';
  import { Autosaver, type SaveState } from '../../data/autosave.ts';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { clickNear } from '../../data/editing.ts';
  import { contentOf, createDocumentEditor, type DocumentEditor } from '../../data/editor.ts';
  import { floating } from '../../data/floating.ts';
  import { useFont } from '../../data/fonts.ts';
  import { GridSpace } from '../../data/gridSpace.svelte.ts';
  import { defineGridView } from '../../data/gridView.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import { loadUndo, storeUndo } from '../../data/undo.ts';
  import Icon from '../Icon.svelte';
  import Editor from './Editor.svelte';
  import Toolbar from './Toolbar.svelte';
  import WidgetPanel from './WidgetPanel.svelte';

  interface Props {
    info: DocumentInfo;
    startEditing: boolean;
  }
  const { info, startEditing }: Props = $props();

  // The same for as long as this is shown. While it closes, its info can be gone already
  const { id } = untrack(() => info);

  let editor = $state.raw<DocumentEditor>();
  let failure = $state<string>();
  let editing = $state(false);
  let options = $state.raw<DocumentOptions>();
  let isAdding = $state(false);
  const space = new GridSpace();
  $effect.pre(() => {
    space.editing = editing;
    if (!editing) {
      space.selected = undefined;
      isAdding = false;
    }
    if (!options) return;
    space.columns = options.columns;
    space.breakText = options.breakText;
  });
  let saveState = $state<SaveState>('saved');
  let saveError = $state<string>();
  let saver: Autosaver | undefined;

  function createEditor(content: DocumentData['content'], mode: DocumentMode, isNew: boolean) {
    const created = createDocumentEditor(content, mode, defineGridView(), state =>
      isNew ? loadUndo(id, state) : state,
    );
    created.use(defineDocChangeHandler(({ state }) => saver?.change(() => contentOf(state))));
    return created;
  }

  // Read once: after that the editor has the newest content
  async function read() {
    try {
      // Or it would be read as it was before that save
      await closing.get(id);
      const read = await request('document.read', { id });
      const created = createEditor(read.content, read.mode, true);
      saver = new Autosaver({
        version: read.version,
        save: (version, content) => request('document.save', { id, version, content }),
        onState(state, error) {
          saveState = state;
          saveError = error;
          // Only then is it what will be read next time
          if (state === 'saved' && editor) storeUndo(id, editor.state);
        },
      });
      const { mode, openInEdit, columns, font, breakText } = read;
      options = { mode, openInEdit, columns, font, breakText };
      editing = startEditing || openInEdit;
      editor = created;
      failure = undefined;
    } catch (reason) {
      failure = (reason as Error).message;
    }
  }

  // Also after reconnecting: it reads what could not be read, and saves what could not be saved
  $effect(() => {
    if (!cove.connected) return;
    if (editor) void saver?.flush();
    else void read();
  });

  function leave() {
    if (!saver || !editor) return;
    storeUndo(id, editor.state);
    const saving = saver.flush().finally(() => {
      if (closing.get(id) === saving) closing.delete(id);
    });
    closing.set(id, saving);
  }
  onMount(() => leave);

  // A window, so that the toolbar and panels stay clear of it
  const corner = floating({
    onPhone: 'docked',
    start: ({ width, height }, screen) => ({
      left: screen.width - width - 24,
      top: screen.height - height - 24,
    }),
  });

  function clickBeside(event: MouseEvent) {
    const { target, currentTarget, button, clientX, clientY } = event;
    if (!editing || !editor || button !== 0) return;
    const isBeside =
      target === currentTarget || (target as Element).matches('.document, .editor-space');
    // Nor on its scrollbar
    if (
      !isBeside ||
      clientX >
        (currentTarget as Element).getBoundingClientRect().left +
          (currentTarget as Element).clientWidth
    )
      return;
    if (clientY < editor.view.dom.getBoundingClientRect().top) return;
    // The browser would take the focus away again
    event.preventDefault();
    clickNear(editor, clientX, clientY);
  }

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (reason) {
      showError((reason as Error).message);
    }
  }

  function setOptions(changes: Partial<DocumentOptions>) {
    // What could be undone was typed in the other mode, and goes
    if (changes.mode && changes.mode !== options!.mode) {
      editor = createEditor(contentOf(editor!.state), changes.mode, false);
    }
    options = { ...options!, ...changes };
    void attempt(() => request('document.update', { id, ...changes }));
  }

  function rename(input: HTMLInputElement) {
    const title = input.value.trim();
    if (!title || title === info.title) {
      input.value = info.title;
      return;
    }
    void attempt(async () => {
      try {
        await request('document.update', { id, title });
      } catch (reason) {
        input.value = info.title;
        throw reason;
      }
    });
  }
</script>

<svelte:window
  onpagehide={leave}
  onbeforeunload={event => {
    if (saveState === 'saved') return;
    leave();
    event.preventDefault();
  }}
/>

<!-- The keyboard gets to every place in the text without it -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="document-scroll" onmousedown={clickBeside}>
  {#if editor && options}
    <article
      class={['document', { editing }]}
      style:--columns={options.columns}
      style:--document-font={useFont(options.font)}
    >
      <header>
        <input
          class="title"
          value={info.title}
          aria-label="Title"
          readonly={!editing}
          onblur={event => rename(event.currentTarget)}
          onkeydown={event => event.key === 'Enter' && event.currentTarget.blur()}
        />
      </header>
      {#if saveState === 'failed'}
        <p class="box error">Not saved: {saveError}</p>
      {:else if saveState === 'stale'}
        <p class="box error">
          {saveError}. What you typed since is not saved.
          <button type="button" onclick={() => location.reload()}>Reload</button>
        </p>
      {/if}
      {#key editor}
        <Editor {editor} {editing} {space}>
          {#if editing}
            <div class={{ behind: isAdding || space.selected }}>
              <Toolbar {editor} {options} onoptions={setOptions} bind:isAdding />
            </div>
            <WidgetPanel {editor} {space} bind:isAdding />
          {/if}
        </Editor>
      {/key}
    </article>
    <button
      type="button"
      class={['edit-document primary', { editing }]}
      title={editing ? 'Done' : 'Edit'}
      aria-label={editing ? 'Done' : 'Edit'}
      onclick={() => (editing = !editing)}
      {@attach corner}
    >
      <Icon name={editing ? 'check' : 'pencil'} />
    </button>
  {:else if failure}
    <p class="box error">{failure}</p>
  {/if}
</div>

<style>
  .document-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  article {
    display: flex;
    flex-direction: column;
    /* Its cells of 3rem and room beside them, see .agents/docs/plan/21-documents.md */
    width: 100%;
    max-width: calc(var(--columns) * 3rem + 4rem);
    /* With its padding, exactly as high as the screen has room for */
    min-height: calc(100% - 8.5rem);
    margin: 0 auto;
    padding: 2.5rem 0 6rem;
    box-sizing: content-box;
  }

  /* The text has its own, so that a click beside it is still in it */
  header,
  .box {
    margin-inline: 2rem;
  }

  .edit-document {
    position: fixed;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 3.25rem;
    height: 3.25rem;
  }

  @media (max-width: 48rem) {
    header,
    .box {
      margin-right: 1rem;
    }

    .edit-document {
      right: 1rem;
      bottom: 1rem;
    }

    /* Above the toolbar */
    .edit-document.editing {
      bottom: calc(var(--covered, 0px) + 4rem);
    }

    /* The widget panel fills the screen there */
    .behind {
      display: none;
    }
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .title {
    flex: 1;
    min-width: 0;
  }
</style>
