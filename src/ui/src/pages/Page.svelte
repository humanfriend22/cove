<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import { cove } from '../data/cove.svelte.ts';
  import Dashboard from '../components/dashboard/Dashboard.svelte';
  import PageContextMenu from '../components/page/PageContextMenu.svelte';
  import PluginPage from '../components/page/PluginPage.svelte';
  import NotFound from './NotFound.svelte';

  const { route }: RouteProps<'/:page'> = $props();
  const page = $derived(cove.pages.find(({ path }) => path === route.pathname));
  const isEditing = $derived('edit' in route.search);

  // A right click on a widget is the widget's own, and so is holding a finger on it
  const beside =
    (open: unknown) =>
    (event: Event): void => {
      if (isEditing || (event.target as Element).closest('.grid-stack-item')) return;
      (open as (event: Event) => void)(event);
    };
</script>

{#if page}
  {#key page.id}
    {#if page.plugin !== null && page.type !== null}
      <PluginPage id={page.id} plugin={page.plugin} type={page.type} settings={page.settings} />
    {:else}
      <PageContextMenu {page}>
        {#snippet children(props)}
          <div
            {...{ ...props, tabindex: undefined }}
            class="space"
            oncontextmenu={beside(props.oncontextmenu)}
            onpointerdown={beside(props.onpointerdown)}
          >
            <Dashboard page={page.id} path={page.path} {isEditing} />
          </div>
        {/snippet}
      </PageContextMenu>
    {/if}
  {/key}
{:else if cove.loaded}
  <NotFound {route} />
{/if}

<style>
  .space {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
</style>
