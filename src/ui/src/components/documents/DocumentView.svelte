<script lang="ts">
  import { onMount } from 'svelte';
  import { type DocumentData, type DocumentInfo } from '#protocol/browser.ts';
  import SwitchField from '../SwitchField.svelte';
  import { Autosaver, type SaveState } from '../../data/autosave.ts';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { showError } from '../../data/notices.svelte.ts';

  interface Props {
    info: DocumentInfo;
    startEditing: boolean;
  }
  const { info, startEditing }: Props = $props();

  let document = $state.raw<DocumentData>();
  let failure = $state<string>();
  let editing = $state(false);
  let openInEdit = $state(false);
  let saveState = $state<SaveState>('saved');
  let saveError = $state<string>();
  let saver: Autosaver | undefined;

  // Read once: after that the editor has the newest content
  async function read() {
    try {
      const read = await request('document.read', { id: info.id });
      saver = new Autosaver({
        version: read.version,
        save: (version, content) => request('document.save', { id: info.id, version, content }),
        onState(state, error) {
          saveState = state;
          saveError = error;
        },
      });
      openInEdit = read.openInEdit;
      editing = startEditing || read.openInEdit;
      document = read;
      failure = undefined;
    } catch (reason) {
      failure = (reason as Error).message;
    }
  }

  // Also after reconnecting: it reads what could not be read, and saves what could not be saved
  $effect(() => {
    if (!cove.connected) return;
    if (document) void saver?.flush();
    else void read();
  });

  const leave = () => void saver?.flush();
  onMount(() => leave);

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (reason) {
      showError((reason as Error).message);
    }
  }

  function rename(input: HTMLInputElement) {
    const title = input.value.trim();
    if (!title || title === info.title) {
      input.value = info.title;
      return;
    }
    void attempt(async () => {
      try {
        await request('document.update', { id: info.id, title });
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

<div class="document-scroll">
  {#if document}
    <article class={['document', { editing }]}>
      <header>
        <input
          class="title"
          value={info.title}
          aria-label="Title"
          readonly={!editing}
          onblur={event => rename(event.currentTarget)}
          onkeydown={event => event.key === 'Enter' && event.currentTarget.blur()}
        />
        <button type="button" class={{ done: editing }} onclick={() => (editing = !editing)}>
          {editing ? 'Done' : 'Edit'}
        </button>
      </header>
      {#if editing}
        <SwitchField
          label="Open ready to edit"
          bind:checked={
            () => openInEdit,
            checked => {
              openInEdit = checked;
              void attempt(() => request('document.update', { id: info.id, openInEdit: checked }));
            }
          }
        />
      {/if}
      {#if saveState === 'failed'}
        <p class="box error">Not saved: {saveError}</p>
      {:else if saveState === 'stale'}
        <p class="box error">
          {saveError}. What you typed since is not saved.
          <button type="button" onclick={() => location.reload()}>Reload</button>
        </p>
      {/if}
      <!-- The editor goes here. Its changes go to saver.change -->
      <pre>{JSON.stringify(document.content, null, 2)}</pre>
    </article>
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
    max-width: 45rem;
    margin: 0 auto;
    padding: 2.5rem 1rem 6rem;
    box-sizing: content-box;
  }

  /* Room for the toolbar, so it never covers the text */
  @media (min-width: 48.01rem) {
    article.editing {
      padding-right: 4rem;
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
