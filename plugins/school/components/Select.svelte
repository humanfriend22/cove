<!-- A list to choose from, grouped by source -->
<script module lang="ts">
  import type { CourseOption } from '../classes.ts';

  export interface Group {
    // Left out when there is only one group
    label?: string;
    options: { value: string; label: string }[];
  }

  export const groupBySource = (options: readonly CourseOption[]): Group[] =>
    [...Map.groupBy(options, ({ source }) => source)].map(([source, found]) => ({
      label: source.name,
      options: found.map(({ key, course }) => ({ value: key, label: course.name ?? 'Without a name' })),
    }));
</script>

<script lang="ts">
  import { Select } from 'bits-ui';
  import Icon from './Icon.svelte';

  interface Props {
    id?: string;
    label: string;
    value: string | null | undefined;
    groups: Group[];
    // Adds "None"
    optional?: boolean;
    onchange: (value: string | null) => void;
  }
  const uid = $props.id();
  const { id = uid, label, value, groups, optional = false, onchange }: Props = $props();

  const shown = $derived(optional ? [{ options: [{ value: '', label: 'None' }] }, ...groups] : groups);
  const items = $derived(shown.flatMap(({ options }) => options));
  const group = $derived(groups.find(({ options }) => options.some(option => option.value === value)));
  const chosen = $derived(group?.options.find(option => option.value === value));
</script>

<Select.Root type="single" {items} bind:value={() => value ?? '', chosen => onchange(chosen || null)}>
  <Select.Trigger {id} aria-label={label}>
    <span>
      {#if chosen}
        {chosen.label}
        {#if group?.label}<span class="muted">{group.label}</span>{/if}
      {:else if value}
        No longer exists
      {:else}
        <span class="muted">{optional ? 'None' : 'Choose...'}</span>
      {/if}
    </span>
    <Icon name="chevron-down" size={14} />
  </Select.Trigger>
  <Select.Portal>
    <Select.Content sideOffset={4}>
      {#each shown as { label, options }, index (index)}
        <Select.Group>
          {#if label}
            <Select.GroupHeading class="subheading" style="padding: 0.5rem 0.75rem 0.25rem">
              {label}
            </Select.GroupHeading>
          {/if}
          {#each options as option (option.value)}
            <Select.Item value={option.value} label={option.label}>{option.label}</Select.Item>
          {/each}
        </Select.Group>
      {/each}
    </Select.Content>
  </Select.Portal>
</Select.Root>
