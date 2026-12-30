<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../../components/Icon.svelte';

  interface Props {
    // The address of the list
    path: string;
    pathname: string;
    // Such as "Add a service"
    add: string;
    list: Snippet;
    children: Snippet;
  }
  const { path, pathname, add, list, children }: Props = $props();
</script>

<div class="main">
  <div class="list">{@render list()}</div>
  <a class="add" href="{path}/new"><Icon name="plus" size={16} /> {add}</a>
</div>

<!-- On a phone what can be added fills the screen, so it only shows when asked for -->
<div class={['panel', { closed: pathname === path }]}>{@render children()}</div>

<style>
  @layer cove {
    .main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      animation: fade-in 180ms ease-out;
    }

    .list {
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: auto;
      padding: 1rem;
    }

    /* With :where, a list can override these with its own styles */
    :where(.list) :global {
      ul {
        flex: none;
        overflow: hidden;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--card);
        list-style: none;
      }

      li + li {
        border-top: 1px solid var(--border);
      }

      li a {
        display: flex;
        align-items: center;
        gap: 0.875rem;
        padding: 0.5rem 1rem;
        color: inherit;
        text-decoration: none;
      }

      li a:hover {
        background: var(--secondary);
      }

      li a[aria-current] {
        background: var(--accent);
      }

      /* Inside, or the list would cut it off */
      li a:focus-visible {
        outline-offset: -2px;
      }

      strong {
        display: block;
        color: var(--heading);
        font-weight: 500;
      }

      small {
        display: block;
        color: var(--muted-foreground);
        font-size: 0.8125rem;
      }
    }

    .panel {
      display: contents;
    }

    .add {
      display: none;
    }

    @media (max-width: 48rem) {
      .closed {
        display: none;
      }

      .add {
        flex: none;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        height: 3rem;
        margin: 0 0.75rem 0.75rem;
        padding: 0 1rem;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background: var(--card);
        color: inherit;
        text-decoration: none;
      }
    }
  }
</style>
