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
  }
  const { title, subtitle, back, header, children, footer }: Props = $props();
</script>

{#snippet backLabel({ label, phoneLabel }: { label: string; phoneLabel: string })}
  <Icon name="chevron-left" size={14} />
  <span class="computer">{label}</span>
  <span class="phone">{phoneLabel}</span>
{/snippet}

<aside aria-label={title}>
  <header>
    {#if back && 'path' in back}
      <a class="back" href={back.path}>{@render backLabel(back)}</a>
    {:else if back}
      <button type="button" class="back" onclick={back.onclick}>{@render backLabel(back)}</button>
    {/if}
    <h2>{title}</h2>
    {#if subtitle}<p>{subtitle}</p>{/if}
    {@render header?.()}
  </header>
  <div class="body">{@render children()}</div>
  {#if footer}<footer>{@render footer()}</footer>{/if}
</aside>

<style>
  @layer cove {
    aside {
      flex: none;
      display: flex;
      flex-direction: column;
      width: 22rem;
      border-left: 1px solid var(--border);
      background: var(--card);
    }

    aside > * {
      animation: fade-in 180ms ease-out;
    }

    header {
      padding: 1rem 1rem 0.75rem;
      border-bottom: 1px solid var(--border);
    }

    .back {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      height: auto;
      margin-bottom: 0.625rem;
      padding: 0;
      border: 0;
      color: var(--muted-foreground);
      text-decoration: none;
    }

    .back:hover {
      color: var(--primary);
    }

    p {
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    .body {
      flex: 1;
      min-height: 0;
      overflow: hidden auto;
    }

    footer {
      padding: 0.75rem 1rem;
      border-top: 1px solid var(--border);
    }

    .phone {
      display: none;
    }

    @media (max-width: 48rem) {
      aside {
        position: fixed;
        inset: 0;
        z-index: 1;
        width: auto;
        border: 0;
        animation: slide-up 180ms ease-out;
      }

      .computer {
        display: none;
      }

      .phone {
        display: inline;
      }
    }

    @keyframes slide-up {
      from {
        transform: translateY(100%);
      }
    }
  }
</style>
