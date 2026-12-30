<script lang="ts">
  import { currentLink, findAddress, setLink } from '../../data/docsKeys.ts';
  import type { DocumentEditor } from '../../data/editor.ts';
  import { toAddress } from '../../data/links.ts';
  import Field from '../Field.svelte';

  interface Props {
    editor: DocumentEditor;
    onclose: () => void;
  }
  const { editor, onclose }: Props = $props();

  const id = $props.id();
  // svelte-ignore state_referenced_locally
  const { state: start } = editor;
  const current = currentLink(start);
  const { from, to } = start.selection;
  let address = $state(
    current?.href ?? findAddress(start.doc.textBetween(from, to, ' '))?.href ?? '',
  );
  let isWrong = $state(false);

  function save(href: string) {
    const tr = setLink(editor.state, href);
    if (tr) editor.view.dispatch(tr);
    onclose();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const typed = address.trim();
    const href = toAddress(typed);
    isWrong = !!typed && !href;
    if (isWrong) return;
    // As it was typed when it is whole already
    save(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(typed) ? typed : (href ?? ''));
  }
</script>

<form onsubmit={submit}>
  <Field for="{id}-address" label="Address">
    <input
      id="{id}-address"
      type="text"
      inputmode="url"
      placeholder="example.com"
      autocomplete="off"
      aria-invalid={isWrong}
      bind:value={address}
    />
  </Field>
  {#if isWrong}<p class="error small">This is not an address of a website, mail or phone</p>{/if}
  <div class="actions">
    {#if current}<button type="button" onclick={() => save('')}>Remove link</button>{/if}
    <button type="submit">Save</button>
  </div>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
  }
</style>
