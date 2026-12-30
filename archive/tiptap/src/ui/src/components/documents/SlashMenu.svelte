<script lang="ts">
  import Icon from '../Icon.svelte';
  import type { SlashItem } from '../../data/slash.ts';

  interface Props {
    items: SlashItem[];
    // Chosen with the arrow keys, which stay in the text
    active: number;
    // Where the / is
    rect: DOMRect;
    onpick: (item: SlashItem) => void;
  }
  const { items, active, rect, onpick }: Props = $props();

  let height = $state(0);
  // Above the line when there is no room below it
  const top = $derived(
    rect.bottom + height + 8 > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4,
  );
</script>

<div
  class="slash-menu popup"
  role="listbox"
  aria-label="Add a block"
  style:top="{top}px"
  style:left="min({rect.left}px, 100vw - 18rem)"
  bind:offsetHeight={height}
>
  {#each items as item, index (item.label)}
    <button
      type="button"
      role="option"
      aria-selected={index === active}
      onmousedown={event => event.preventDefault()}
      onclick={() => onpick(item)}
      {@attach node => {
        if (index === active) node.scrollIntoView({ block: 'nearest' });
      }}
    >
      <Icon name={item.icon} size={16} />
      {item.label}
    </button>
  {:else}
    <p class="muted">Nothing found</p>
  {/each}
</div>

<style>
  .slash-menu {
    position: fixed;
    z-index: 2;
    display: flex;
    flex-direction: column;
    width: 17.5rem;
    max-height: 21.25rem;
    overflow-y: auto;
  }

  button {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.625rem;
  }
</style>
