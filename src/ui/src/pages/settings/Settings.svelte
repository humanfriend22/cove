<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import { cove } from '../../data/cove.svelte.ts';
  import { countOf, listUpdates } from '../../data/plugins.svelte.ts';
  import { hasProblem } from '../../data/problems.ts';

  const { children, route }: LayoutProps = $props();

  const problems = $derived(cove.services.filter(hasProblem).length);
  const updates = $derived(listUpdates().length);

  const links = $derived([
    {
      path: '/cove/settings/services',
      label: 'Services',
      badge: problems && { text: countOf(problems, 'problem'), color: 'warning' },
    },
    { path: '/cove/settings/pages', label: 'Pages' },
    {
      path: '/cove/settings/plugins',
      label: 'Plugins',
      badge: updates && { text: countOf(updates, 'update'), color: 'updates' },
    },
    { path: '/cove/settings/theme', label: 'Theme' },
  ]);
</script>

<div class="settings">
  <nav aria-label="Settings">
    {#each links as { path, label, badge } (path)}
      <a href={path} data-preload="viewport" aria-current={route.pathname.startsWith(path) ? 'page' : undefined}>
        {label}
        {#if badge}
          <span class="count {badge.color} small">{badge.text}</span>
          <span class="dot {badge.color}" role="img" aria-label={badge.text}></span>
        {/if}
      </a>
    {/each}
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
