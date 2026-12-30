<!-- The menu of a page, from its icon in the sidebar and from the page itself -->
<script lang="ts">
  import { ContextMenu } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import type { PageInfo } from '#protocol/browser.ts';
  import Icon from './Icon.svelte';

  interface Props {
    page: PageInfo;
    // What is right-clicked, with what makes it open the menu
    children: Snippet<[Record<string, unknown>]>;
  }
  const { page, children }: Props = $props();
</script>

{#snippet link(path: string, icon: string, label: string)}
  <ContextMenu.Item>
    {#snippet child({ props })}
      <a {...props} href={path}><Icon name={icon} size={16} /> {label}</a>
    {/snippet}
  </ContextMenu.Item>
{/snippet}

<ContextMenu.Root>
  <ContextMenu.Trigger>
    {#snippet child({ props })}{@render children(props)}{/snippet}
  </ContextMenu.Trigger>
  <ContextMenu.Portal>
    <ContextMenu.Content aria-label={page.label}>
      {#if page.document}
        {@render link(`/documents/${page.document}?edit`, 'pencil', 'Edit document')}
      {/if}
      {@render link(`${page.path}?edit`, 'layout-dashboard', 'Edit layout')}
      {@render link(`/settings/pages/${page.id}`, 'sliders-horizontal', 'Settings')}
    </ContextMenu.Content>
  </ContextMenu.Portal>
</ContextMenu.Root>
