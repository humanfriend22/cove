<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    title: string;
    subtitle?: string;
    // On a phone it fills the screen, so there it goes back to the list behind it
    back?: { label: string; phoneLabel: string } & ({ path: string } | { onclick: () => void });
    header?: Snippet;
    children: Snippet;
    footer?: Snippet | undefined;
    onclose?: () => void;
  }
  const { title, subtitle, back, header, children, footer, onclose }: Props = $props();
</script>

{#snippet backLabel({ label, phoneLabel }: { label: string; phoneLabel: string })}
  <Icon name="chevron-left" size={14} />
  <span class="computer">{label}</span>
  <span class="phone">{phoneLabel}</span>
{/snippet}

<aside class="panel" aria-label={title}>
  <header>
    {#if back && 'path' in back}
      <a href={back.path}>{@render backLabel(back)}</a>
    {:else if back}
      <button type="button" onclick={back.onclick}>
        {@render backLabel(back)}
      </button>
    {/if}
    <h2>{title}</h2>
    {#if onclose}
      <div class="close">
        <button type="button" aria-label="Close" onclick={onclose}>
          <Icon name="x" size={16} />
        </button>
      </div>
    {/if}
    {#if subtitle}<p>{subtitle}</p>{/if}
    {@render header?.()}
  </header>
  <div class="body">{@render children()}</div>
  {#if footer}<footer>{@render footer()}</footer>{/if}
</aside>

<style>
  .panel {
    flex: none;
    display: flex;
    flex-direction: column;
    width: 22rem;
  }

  header > a,
  header > button {
    display: inline-flex;
    align-items: center;
  }

  header {
    position: relative;
  }

  .close {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
  }

  .phone {
    display: none;
  }

  @media (max-width: 48rem) {
    .panel {
      position: fixed;
      inset: 0;
      z-index: 1;
      width: auto;
    }

    .computer {
      display: none;
    }

    .phone {
      display: inline;
    }
  }
</style>
