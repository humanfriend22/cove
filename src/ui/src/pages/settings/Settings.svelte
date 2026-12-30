<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import { cove } from '../../data/cove.svelte.ts';
  import { countOf, listUpdates } from '../../data/plugins.svelte.ts';
  import { hasProblem } from '../../data/problems.ts';

  const { children, route }: LayoutProps = $props();

  const problems = $derived(cove.services.filter(hasProblem).length);
  const problemText = $derived(countOf(problems, 'problem'));
  const updates = $derived(listUpdates().length);
  const updateText = $derived(countOf(updates, 'update'));

  const isCurrent = (path: string) => (route.pathname.startsWith(path) ? 'page' : undefined);
</script>

<div class="settings">
  <nav aria-label="Settings">
    <a
      href="/settings/services"
      data-preload="viewport"
      aria-current={isCurrent('/settings/services')}
    >
      Services
      {#if problems}
        <span class="count warning small">{problemText}</span>
        <span class="dot" role="img" aria-label={problemText}></span>
      {/if}
    </a>
    <a href="/settings/pages" data-preload="viewport" aria-current={isCurrent('/settings/pages')}>
      Pages
    </a>
    <a
      href="/settings/plugins"
      data-preload="viewport"
      aria-current={isCurrent('/settings/plugins')}
    >
      Plugins
      {#if updates}
        <span class="count updates small">{updateText}</span>
        <span class="dot updates" role="img" aria-label={updateText}></span>
      {/if}
    </a>
    <a href="/settings/theme" data-preload="viewport" aria-current={isCurrent('/settings/theme')}>
      Theme
    </a>
  </nav>
  {@render children()}
</div>

<style>
  .settings {
    display: flex;
    height: calc(100dvh - var(--bar-height));
  }

  nav {
    flex: none;
    display: flex;
    flex-direction: column;
    width: 12.5rem;
  }

  a {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .dot {
    display: none;
    width: 0.4375rem;
    height: 0.4375rem;
  }

  /* A row of tabs */
  @media (max-width: 48rem) {
    .settings {
      flex-direction: column;
    }

    nav {
      flex-direction: row;
      width: auto;
    }

    a {
      flex: 1;
      justify-content: center;
    }

    .count {
      display: none;
    }

    .dot {
      display: block;
    }
  }
</style>
