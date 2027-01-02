<!-- Uploads a picture as soon as it is chosen -->
<script lang="ts">
  import { FILES_ADDRESS } from '#protocol/address.ts';
  import { MAX_PICTURE_MB, PICTURE_TYPES } from '#protocol/widgets.ts';
  import { showError } from '../data/notices.svelte.ts';

  interface Props {
    id: string;
    // A file name
    value: string | undefined;
    onchange: (value: string) => void;
  }
  const { id, value, onchange }: Props = $props();

  let input: HTMLInputElement;
  let isUploading = $state(false);
  const closed = new AbortController();
  $effect(() => () => closed.abort());

  async function upload(file: File | undefined) {
    // So that the same file can be chosen again
    input.value = '';
    if (!file) return;
    if (file.size > MAX_PICTURE_MB * 1024 * 1024) {
      showError(`A picture can be at most ${MAX_PICTURE_MB} MB`);
      return;
    }
    isUploading = true;
    try {
      const response = await fetch(FILES_ADDRESS, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
        signal: closed.signal,
      });
      const answer = await response.text();
      if (!response.ok) throw new Error(answer);
      if (!closed.signal.aborted) onchange(answer);
    } catch (reason) {
      if (!closed.signal.aborted) {
        showError(`The picture was not uploaded: ${(reason as Error).message}`);
      }
    } finally {
      isUploading = false;
    }
  }
</script>

<input
  bind:this={input}
  type="file"
  accept={Object.keys(PICTURE_TYPES).join()}
  hidden
  onchange={event => upload(event.currentTarget.files?.[0])}
/>
<button {id} type="button" disabled={isUploading} onclick={() => input.click()}>
  {isUploading ? 'Uploading...' : value ? 'Choose another picture' : 'Choose a picture'}
</button>

<style>
  button {
    width: 100%;
  }
</style>
