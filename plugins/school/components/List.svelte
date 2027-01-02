<!-- The middle column: what is listed, with its tabs or the search above it -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { linkTo, type Place, type Tab } from '../place.ts';
  import Icon from './Icon.svelte';

  interface Props {
    title: string;
    place: Place;
    // The open one, which is not that of the address when the class has nothing in it
    tab: Tab | undefined;
    tabs: { tab: Tab | undefined; label: string }[];
    query: string | undefined;
    children: Snippet;
  }
  let { title, place, tab: openTab, tabs, query = $bindable(), children }: Props = $props();

  const hint = $derived(place.class === undefined ? 'Search all classes' : 'Search this class');

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') query = undefined;
  }
</script>

<section aria-label={title}>
  <header>
    <div>
      {#if query === undefined}
        <h1>{title}</h1>
        <button type="button" aria-label="Search" title="Search" onclick={() => (query = '')}>
          <Icon name="search" />
        </button>
      {:else}
        <input
          type="search"
          aria-label={hint}
          placeholder={hint}
          bind:value={query}
          {onkeydown}
          {@attach node => node.focus()}
        />
        <button type="button" aria-label="Close search" title="Close search" onclick={() => (query = undefined)}>
          <Icon name="x" />
        </button>
      {/if}
    </div>
    {#if query === undefined}
      <nav aria-label="What to list">
        {#each tabs as { tab, label } (label)}
          <a href={linkTo({ class: place.class, tab })} aria-current={tab === openTab ? 'page' : undefined}>{label}</a>
        {/each}
      </nav>
    {/if}
  </header>

  <!-- Another list starts at its top -->
  {#key `${place.class} ${openTab}`}
    <div class="content">{@render children()}</div>
  {/key}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
  }

  /* As high as the header on the right, so that their lines meet */
  header {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    height: 6.75rem;
    padding: 0.75rem;
    border-bottom: 1px solid var(--border);
  }

  header > div {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 2.125rem;
  }

  h1 {
    flex: 1;
    min-width: 0;
    padding-left: 0.25rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  input {
    flex: 1;
    min-width: 0;
  }

  button {
    width: 2.125rem;
    height: 2.125rem;
    padding: 0;
    border: 0;
    color: var(--muted-foreground);
  }

  nav {
    display: flex;
    padding: 0.1875rem;
    border-radius: var(--radius);
    background: var(--card);
  }

  /* As wide as their text, since not all of them would fit with the same width */
  nav a {
    flex: 1 1 auto;
    padding: 0.25rem;
    border-radius: var(--radius);
    color: inherit;
    text-align: center;
    text-decoration: none;
  }

  nav a:hover {
    color: var(--primary);
  }

  nav a[aria-current] {
    background: var(--accent);
    color: var(--accent-foreground);
  }

  .content {
    flex: 1;
    min-height: 0;
    padding-bottom: 1rem;
    overflow-y: auto;
  }

  @container (width < 44rem) {
    header {
      height: auto;
      gap: 0.25rem;
      padding-top: 0.25rem;
    }

    header > div {
      height: 2.75rem;
    }

    input,
    button {
      height: 2.75rem;
    }

    button {
      width: 2.75rem;
    }

    nav a {
      padding-block: 0.5625rem;
    }
  }
</style>
