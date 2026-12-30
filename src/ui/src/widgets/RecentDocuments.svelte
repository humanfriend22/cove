<!-- The documents that changed last -->
<script lang="ts">
  import { cove } from '../data/cove.svelte.ts';
  import { describeTime } from '../data/time.ts';

  interface Props {
    // Its path. Undefined for all of them
    folder: string | undefined;
  }
  const { folder }: Props = $props();

  const MOST = 20;
  const recent = $derived(
    (cove.documents ?? [])
      .filter(document => !folder || `${document.folder}/`.startsWith(`${folder}/`))
      .slice(0, MOST),
  );

  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
</script>

{#if recent.length}
  <ul class="recent-documents">
    {#each recent as { id, title, updatedAt } (id)}
      <li>
        <a href="/documents/{id}">
          <span>{title}</span>
          <small class="muted">{describeTime(updatedAt, Math.max(now, updatedAt))}</small>
        </a>
      </li>
    {/each}
  </ul>
{:else}
  <p class="card-notice">{folder ? 'This folder has' : 'You have'} no documents yet</p>
{/if}

<style>
  li {
    height: var(--row);
    scroll-snap-align: start;
  }

  a {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 100%;
  }

  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    flex: none;
  }

  p {
    display: grid;
    place-content: center;
    box-sizing: border-box;
    min-height: 100%;
  }
</style>
