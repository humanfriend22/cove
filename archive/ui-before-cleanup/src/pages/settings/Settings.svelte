<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import { cove } from '../../data/connection.svelte.ts';
  import { hasProblem } from '../../data/problems.ts';

  const { children, route }: LayoutProps = $props();

  const problems = $derived(cove.services.filter(hasProblem).length);
  const problemText = $derived(`${problems} ${problems === 1 ? 'problem' : 'problems'}`);

  const isCurrent = (path: string) => (route.pathname.startsWith(path) ? 'page' : undefined);
</script>

<div class="settings">
  <nav aria-label="Settings">
    <a href="/settings/services" aria-current={isCurrent('/settings/services')}>
      Services
      {#if problems}
        <span class="count">{problemText}</span>
        <span class="dot" role="img" aria-label={problemText}></span>
      {/if}
    </a>
    <a href="/settings/pages" aria-current={isCurrent('/settings/pages')}>Pages</a>
  </nav>
  {@render children()}
</div>

<style>
  @layer cove {
    .settings {
      display: flex;
      height: 100dvh;
    }

    nav {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      width: 12.5rem;
      padding: 0.75rem;
      border-right: 1px solid var(--border);
    }

    a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 2.25rem;
      padding: 0 0.75rem;
      border-radius: var(--radius);
      color: inherit;
      text-decoration: none;
    }

    a:hover {
      background: var(--secondary);
    }

    a[aria-current] {
      background: var(--accent);
      color: var(--accent-foreground);
    }

    .count {
      color: var(--warning);
      font-size: 0.8125rem;
    }

    .dot {
      display: none;
      width: 0.4375rem;
      height: 0.4375rem;
      border-radius: 50%;
      background: var(--warning);
    }

    /* A row of tabs */
    @media (max-width: 48rem) {
      .settings {
        flex-direction: column;
      }

      nav {
        flex-direction: row;
        width: auto;
        padding-bottom: 0;
        border: 0;
      }

      a {
        flex: 1;
        justify-content: center;
        gap: 0.375rem;
        height: 2.75rem;
      }

      .count {
        display: none;
      }

      .dot {
        display: block;
      }
    }
  }
</style>
