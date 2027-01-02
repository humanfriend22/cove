<!-- A list in groups by day, with what is over folded below -->
<script lang="ts" generics="T extends Entry">
  import type { Snippet } from 'svelte';
  import type { Entry } from '../classes.ts';
  import type { Group } from '../due.ts';
  import Fold from './Fold.svelte';

  interface Props {
    groups: Group<T>[];
    empty: string;
    colors?: Partial<Record<Group<T>['label'], string>>;
    over: T[];
    overLabel: string;
    row: Snippet<[entry: T, isInGroup: boolean]>;
  }
  const { groups, empty, colors = {}, over, overLabel, row }: Props = $props();

  let isUnfolded = $state(false);
</script>

{#each groups as { label, entries } (label)}
  <section>
    <h2 class={['subheading', colors[label]]}>{label}</h2>
    {#each entries as entry (entry.key)}
      {@render row(entry, true)}
    {/each}
  </section>
{:else}
  <p class="muted">{empty}</p>
{/each}

{#if over.length}
  <div>
    <Fold label={overLabel} isOpen={isUnfolded} ontoggle={() => (isUnfolded = !isUnfolded)}>
      {#snippet note()}<span class="small muted">{over.length}</span>{/snippet}
      {#each over as entry (entry.key)}
        {@render row(entry, false)}
      {/each}
    </Fold>
  </div>
{/if}

<style>
  /* Stays at the top while its group scrolls */
  h2 {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 1rem 1rem 0.375rem;
    background: var(--background);
  }

  /* The theme gives a subheading its own colour */
  h2.error {
    color: var(--destructive);
  }

  h2.warning {
    color: var(--warning);
  }

  p {
    padding: 1rem;
  }

  div {
    margin-top: 1rem;
    border-top: 1px solid var(--border);
  }
</style>
