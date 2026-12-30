<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../../components/Icon.svelte';

  interface Props {
    // The address of the list
    path: string;
    pathname: string;
    // Such as "Add a service"
    add: string;
    list: Snippet;
    children: Snippet;
  }
  const { path, pathname, add, list, children }: Props = $props();
</script>

<div class="main-pane">
  <div class="list-pane">{@render list()}</div>
  <a class="add-new" href="{path}/new"><Icon name="plus" size={16} /> {add}</a>
</div>

<!-- On a phone what can be added fills the screen, so it only shows when asked for -->
<div class={['detail', { closed: pathname === path }]}>{@render children()}</div>

<style>
  .main-pane {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .list-pane {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: auto;
  }

  .detail {
    display: contents;
  }

  .add-new {
    display: none;
  }

  @media (max-width: 48rem) {
    .closed {
      display: none;
    }

    .add-new {
      flex: none;
      display: flex;
      align-items: center;
      height: 3rem;
    }
  }
</style>
