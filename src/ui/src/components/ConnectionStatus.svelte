<script lang="ts">
  import Icon from './Icon.svelte';
  import { cove } from '../data/cove.svelte.ts';

  const label = $derived(cove.connected ? 'Connected to Cove' : 'No connection to Cove');
</script>

<!-- Both icons are always here. They come from Cove, which cannot send the second one once it is gone -->
<span
  class={['connection', { connected: cove.connected, lost: cove.connected === false }]}
  role="img"
  aria-label={label}
  title={label}
>
  <Icon name="radio-receiver" />
  <Icon name="octagon-exclamation-point" />
</span>

<style>
  .connection {
    flex: none;
    display: grid;
    place-items: center;
    width: 2.5rem;
  }

  .connection > :global(svg) {
    grid-area: 1 / 1;
    visibility: hidden;
  }

  .connected > :global(svg:first-child),
  .lost > :global(svg:last-child) {
    visibility: visible;
  }
</style>
