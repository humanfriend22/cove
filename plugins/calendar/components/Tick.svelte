<script lang="ts">
  import type { CalendarItem } from '../items.ts';

  const { item }: { item: CalendarItem } = $props();
</script>

<input
  type="checkbox"
  aria-label="Done: {item.title}"
  title={item.isDoneBySource ? `Done, says ${item.collection.label}` : 'Mark as done'}
  checked={item.isDone}
  disabled={item.isDoneBySource}
  onchange={() => (item.record.done = !item.isDone)}
/>

<style>
  input {
    flex: none;
  }
</style>
