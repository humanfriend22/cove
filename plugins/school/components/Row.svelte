<!-- One line of a list, which opens on the right -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { SchoolClass } from '../classes.ts';
  import Icon from './Icon.svelte';

  interface Props {
    name: string | null;
    href: string;
    isOpen: boolean;
    isMuted?: boolean;
    icon?: string;
    title?: string | null;
    indent?: number;
    schoolClass?: SchoolClass | undefined;
    // What can be clicked without opening it
    before?: Snippet;
    children?: Snippet;
  }
  const {
    name,
    href,
    isOpen,
    isMuted = false,
    icon,
    title,
    indent = 0,
    schoolClass,
    before,
    children,
  }: Props = $props();
</script>

<div class={['row', { isOpen }]} style:padding-left="{1 + indent}rem">
  {@render before?.()}
  <a {href} {title} aria-current={isOpen ? 'true' : undefined}>
    {#if icon}
      <span class="icon muted"><Icon name={icon} size={16} /></span>
    {/if}
    <span class={['name', { muted: isMuted }]}>{name}</span>
    {@render children?.()}
    {#if schoolClass}
      <span class="icon muted" title={schoolClass.name}>
        <Icon name={schoolClass.icon} label={schoolClass.name} size={16} />
      </span>
    {/if}
  </a>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    /* Below the heading of its group, which stays at the top */
    scroll-margin-top: 2.75rem;
  }

  .row:hover {
    background: var(--secondary);
  }

  .row.isOpen {
    background: var(--accent);
  }

  a {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    min-height: 2.5rem;
    padding: 0.5rem 1rem 0.5rem 0;
    color: inherit;
    text-decoration: none;
    white-space: nowrap;
  }

  a:focus-visible {
    outline-offset: -2px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;
  }

  .name:not(.muted) {
    color: var(--heading);
  }

  .icon {
    display: flex;
  }

  @container (width < 44rem) {
    a {
      min-height: 2.875rem;
    }

    /* What is open fills the screen, so nothing in the list is */
    .row.isOpen {
      background: none;
    }
  }
</style>
