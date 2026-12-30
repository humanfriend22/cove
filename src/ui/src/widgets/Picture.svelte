<script lang="ts">
  import { FILES_ADDRESS } from '#protocol/files.ts';
  import { FILL } from '#protocol/widgets.ts';

  interface Props {
    // The name of its file
    picture: string;
    fit: string;
    description: string | undefined;
  }
  const { picture, fit, description = '' }: Props = $props();

  // The one that could not be shown, so that another is tried
  let failed = $state<string>();
</script>

{#if failed === picture}
  <p class="card-notice">This picture could not be shown</p>
{:else}
  <img
    src="{FILES_ADDRESS}/{picture}"
    alt={description}
    class={{ fill: fit === FILL }}
    draggable="false"
    onerror={() => (failed = picture)}
  />
{/if}

<style>
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .fill {
    object-fit: cover;
  }

  p {
    display: grid;
    place-content: center;
    box-sizing: border-box;
    min-height: 100%;
  }
</style>
