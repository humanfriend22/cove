<script lang="ts">
  import { Select } from 'bits-ui';
  import Icon from './Icon.svelte';

  interface Props {
    id?: string;
    label: string;
    // Undefined when nothing is chosen
    value: string | undefined;
    options: { value: string; label: string }[];
    // Adds "None"
    optional?: boolean;
    invalid?: boolean;
    onchange: (value: string | undefined) => void;
  }
  const uid = $props.id();
  const {
    id = uid,
    label,
    value,
    options,
    optional = false,
    invalid = false,
    onchange,
  }: Props = $props();

  const items = $derived(optional ? [{ value: '', label: 'None' }, ...options] : options);
  const chosen = $derived(options.find(option => option.value === value));
</script>

<Select.Root
  type="single"
  {items}
  bind:value={() => value ?? '', chosen => onchange(chosen || undefined)}
>
  <Select.Trigger {id} aria-label={label} aria-invalid={invalid}>
    <span>{chosen?.label ?? (value ? 'No longer exists' : 'Choose...')}</span>
    <Icon name="chevron-down" size={14} />
  </Select.Trigger>
  <Select.Portal>
    <Select.Content sideOffset={4}>
      {#each items as item (item.value)}
        <Select.Item value={item.value} label={item.label}>{item.label}</Select.Item>
      {/each}
    </Select.Content>
  </Select.Portal>
</Select.Root>
