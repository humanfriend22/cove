<script lang="ts">
  import { Select } from 'bits-ui';
  import { untrack } from 'svelte';
  import type { FieldInfo } from '#protocol/browser.ts';

  interface Props {
    field: FieldInfo;
    // What the record has now, which can change while the cell is open
    value: unknown;
    // Whether a date opens with its calendar
    pick?: boolean | undefined;
    // Only when something was changed. Null empties the cell
    onsave: (value: unknown) => void;
    // Step is 1 for the next cell and -1 for the one before, after Tab
    onclose: (step?: 1 | -1) => void;
  }
  const { field, value, pick = false, onsave, onclose }: Props = $props();

  // In the user's own time zone. This locale writes it as 2027-01-12 09:00
  const toLocal = (moment: unknown) =>
    new Date(moment as string)
      .toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })
      .replace(' ', 'T');

  function toText(value: unknown) {
    if (value === null || value === undefined) return '';
    return field.kind === 'datetime' ? toLocal(value) : String(value);
  }

  function fromText(text: string) {
    if (text === '') return null;
    if (field.kind === 'datetime') return new Date(text).toISOString();
    // Core says what is wrong with one that is not a number
    if (field.kind === 'number' && Number.isFinite(Number(text))) return Number(text);
    return text;
  }

  const start = untrack(() => toText(value));
  let text = $state(start);
  const changedMeanwhile = $derived(toText(value) !== start);
  // Removing the input leaves it too, which must not save again
  let isClosed = false;
  let isTyped = false;

  function close(keep: boolean, step?: 1 | -1) {
    if (isClosed) return;
    isClosed = true;
    if (keep && text !== start) onsave(fromText(text));
    onclose(step);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') close(true);
    else if (event.key === 'Escape') close(false);
    else if (event.key === 'Tab') close(true, event.shiftKey ? -1 : 1);
    else {
      isTyped = true;
      return;
    }
    event.preventDefault();
  }

  // A day chosen in the calendar is the whole value. A time may still follow one, and typing
  // changes the value part by part
  function onchange() {
    if (field.kind === 'date' && !isTyped) close(true);
  }

  function enter(node: HTMLInputElement) {
    node.focus();
    node.select();
    if (!pick || (field.kind !== 'date' && field.kind !== 'datetime')) return;
    try {
      node.showPicker();
    } catch {
      // The browser does not allow it here, and the input's own button still does
    }
  }
</script>

{#if field.kind === 'select'}
  <Select.Root
    type="single"
    open
    onOpenChange={open => !open && close(false)}
    bind:value={
      () => text,
      chosen => {
        text = chosen;
        close(true);
      }
    }
  >
    <Select.Trigger aria-label={field.label}><span>{text || 'Empty'}</span></Select.Trigger>
    <Select.Portal>
      <Select.Content sideOffset={4}>
        {#each field.choices ?? [] as choice (choice)}
          <Select.Item value={choice} label={choice}>{choice}</Select.Item>
        {/each}
        <Select.Item value="" label="Empty">Empty</Select.Item>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
{:else}
  <input
    type={field.kind === 'date' ? 'date' : field.kind === 'datetime' ? 'datetime-local' : 'text'}
    inputmode={field.kind === 'number' ? 'decimal' : undefined}
    aria-label={field.label}
    bind:value={text}
    {onkeydown}
    {onchange}
    onblur={() => close(true)}
    {@attach node => untrack(() => enter(node))}
  />
  {#if changedMeanwhile}
    <p role="status">Changed meanwhile to “{toText(value)}”. Enter keeps yours, Esc that one.</p>
  {/if}
{/if}

<style>
  @layer cove {
    input {
      width: 100%;
      color: var(--heading);
    }

    p {
      position: absolute;
      z-index: 2;
      top: 100%;
      left: 0;
      padding: 0.375rem 0.625rem;
      border: 1px solid var(--warning);
      border-radius: var(--radius);
      background: var(--popover);
      white-space: normal;
    }
  }
</style>
