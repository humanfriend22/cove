<!-- The title of an item, which shows whether it is done or missing -->
<script lang="ts">
  import type { CalendarItem } from '../items.ts';

  const { item }: { item: CalendarItem } = $props();
</script>

<span class={['name', { 'done muted': item.isDone, error: item.isMissing }]}>{item.title}</span>

<style>
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;
  }

  .name:not(.done, .error) {
    color: var(--heading);
  }

  .done {
    text-decoration: line-through;
  }
</style>
