<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    // The id of the search box
    id: string;
    // The name of a Lucide icon
    value: string | null;
  }
  let { id, value = $bindable() }: Props = $props();

  const SUGGESTIONS = [
    'house',
    'graduation-cap',
    'paw-print',
    'server',
    'calculator',
    'book-open',
    'notebook-pen',
    'file-text',
    'star',
    'calendar',
    'list',
    'lightbulb',
    'school',
    'university',
    'backpack',
    'pencil',
    'pen',
    'ruler',
  ];
  const MAX_RESULTS = 30;

  let search = $state('');
  let tags = $state.raw<Record<string, string[]>>();
  // Not simply the chosen one, or the icons would move under the pointer after a click
  let first = $state(untrack(() => value));

  const query = $derived(search.trim().toLowerCase());
  const suggestions = $derived(
    [...new Set(first ? [first, ...SUGGESTIONS] : SUGGESTIONS)].slice(0, SUGGESTIONS.length),
  );
  const shown = $derived(query && tags ? findIcons(tags, query) : suggestions);

  // The search words are 0.6 MB, so they only load when they are needed
  async function loadTags() {
    tags ??= (await import('lucide-static/tags.json')).default;
  }

  function findIcons(tags: Record<string, string[]>, query: string) {
    const parts = query.split(/[\s-]+/);
    const rank = (name: string) => {
      if (name === query) return 0;
      if (name.split('-').includes(query) || tags[name]!.includes(query)) return 1;
      return name.startsWith(query) ? 2 : 3;
    };
    return Object.keys(tags)
      .filter(name => {
        const words = [name, ...tags[name]!]
          .join(' ')
          .toLowerCase()
          .split(/[\s-]+/);
        return parts.every(part => words.some(word => word.startsWith(part)));
      })
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, MAX_RESULTS);
  }
</script>

<input
  {id}
  type="search"
  placeholder="Search icons"
  autocomplete="off"
  bind:value={search}
  onfocus={loadTags}
  oninput={() => (first = value)}
  onkeydown={event => {
    // Would save the form
    if (event.key === 'Enter') event.preventDefault();
  }}
/>
<div>
  {#each shown as name (name)}
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={name === value}
      onclick={() => (value = name === value ? null : name)}
    >
      <Icon {name} />
    </button>
  {:else}
    <p>No icon matches.</p>
  {/each}
</div>

<style>
  @layer cove {
    div {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 0.25rem;
      margin-top: 0.5rem;
    }

    button {
      display: grid;
      place-items: center;
      height: 2.5rem;
      padding: 0;
      border-color: transparent;
    }

    button:hover {
      background: var(--secondary);
    }

    button[aria-pressed='true'] {
      border-color: var(--primary);
      color: var(--primary);
    }

    p {
      grid-column: 1 / -1;
      color: var(--muted-foreground);
    }
  }
</style>
