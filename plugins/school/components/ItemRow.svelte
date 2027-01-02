<script lang="ts">
  import { describeType, type Item } from '../classes.ts';
  import { describeDay, isDone, isMissing, isNew } from '../due.ts';
  import Icon from './Icon.svelte';
  import Row from './Row.svelte';

  interface Props {
    item: Item;
    now: Date;
    href: string;
    isOpen: boolean;
    showsClass?: boolean;
    indent?: number;
  }
  const { item, now, href, isOpen, showsClass = false, indent = 0 }: Props = $props();

  const ICONS: Record<string, string> = {
    Assignment: 'square-pen',
    Discussion: 'message-square',
    ExternalTool: 'puzzle',
    ExternalUrl: 'external-link',
    File: 'paperclip',
    Quiz: 'circle-question-mark',
  };

  const record = $derived(item.task?.record);
  const done = $derived(record !== undefined && isDone(record));
</script>

<Row
  name={item.title}
  {href}
  {isOpen}
  isMuted={done}
  icon={ICONS[item.record.type ?? ''] ?? 'file-text'}
  title={describeType(item)}
  {indent}
  schoolClass={showsClass ? item.schoolClass : undefined}
>
  {#if done}
    <span class="done muted" role="img" aria-label="Done"><Icon name="check" size={16} /></span>
  {:else if record && isMissing(record)}
    <span class="small error">Missing</span>
  {:else if record?.due}
    <span class="small muted">{describeDay(record.due, now)}</span>
  {:else if isNew(item.record.addedAt, now)}
    <span class="small success">New</span>
  {/if}
</Row>

<style>
  .done {
    display: flex;
  }
</style>
