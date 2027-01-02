<!-- The rows of a list setting, each with a form of its own. One is open at a time -->
<script lang="ts">
  import type { ListSetting, SavedCollection } from '@cove/sdk/builders';
  import { Accordion } from 'bits-ui';
  import { untrack } from 'svelte';
  import { isGroup, listLeaves } from '#protocol/settings.ts';
  import { cove } from '../data/cove.svelte.ts';
  import { dropEmpty, fillIn, type SettingDefinitions, type SettingValues } from '../data/settings.ts';
  import { capitalize } from '../data/utils.svelte.ts';
  import Icon from './Icon.svelte';
  import SettingsForm from './SettingsForm.svelte';

  interface Props {
    setting: ListSetting;
    value: unknown[];
    plugin: string | null;
    service?: string | undefined;
    canCreate: boolean;
    // The path of the setting that has a problem, from this list on, such as "0.courses"
    invalid?: string | undefined;
    onchange: (value: unknown[]) => void;
  }
  const { setting, value, plugin, service, canCreate, invalid, onchange }: Props = $props();

  const itemLabel = $derived(setting.itemLabel ?? 'row');

  // A single setting is shown as a group with only that one, named after the row
  const isSingle = $derived(!isGroup(setting.item));
  const definitions = $derived((isSingle ? { [itemLabel]: setting.item } : setting.item) as SettingDefinitions);
  const toValues = (row: unknown) => (isSingle ? { [itemLabel]: row } : row) as SettingValues;
  const toRow = (values: SettingValues) => (isSingle ? values[itemLabel] : values);

  let problem = $derived(invalid);
  const [invalidRow, invalidName] = $derived(problem?.split('.') ?? []);

  // The number of the open row, as text
  let open = $state(untrack(() => invalidRow ?? ''));

  function findTitle(row: unknown, index: number) {
    const filled = listLeaves(definitions, toValues(row)).filter(({ value }) => value);
    const text = filled.find(({ setting }) => setting.kind === 'text')?.value as string | undefined;
    const saved = filled.find(({ setting }) => setting.kind === 'collection')?.value as SavedCollection | undefined;
    const collection = cove.collections?.find(({ id }) => id === saved?.id);
    return text ?? collection?.label ?? `${capitalize(itemLabel)} ${index + 1}`;
  }

  function addRow() {
    open = String(value.length);
    onchange([...value, toRow(dropEmpty(fillIn(definitions, {})))]);
  }

  function removeRow(index: number) {
    open = '';
    // The rows after this one move up, so it would be shown in the wrong one
    problem = undefined;
    onchange(value.toSpliced(index, 1));
  }
</script>

<Accordion.Root type="single" bind:value={open}>
  {#each value as row, index (index)}
    <Accordion.Item value={String(index)}>
      <Accordion.Header level={3}>
        <Accordion.Trigger>
          <Icon name="chevron-right" size={14} />
          <span>{findTitle(row, index)}</span>
        </Accordion.Trigger>
      </Accordion.Header>
      <Accordion.Content forceMount>
        {#snippet child({ props, open })}
          {#if open}
            <div {...props} class="row">
              <SettingsForm
                {definitions}
                {plugin}
                {service}
                {canCreate}
                bind:values={() => toValues(value[index]), values => onchange(value.with(index, toRow(values)))}
                invalid={invalidRow === String(index) ? (invalidName ?? itemLabel) : undefined}
                hidesLabel={setting.item.kind === 'collection'}
              />
              <button type="button" class="danger" onclick={() => removeRow(index)}>Remove</button>
            </div>
          {/if}
        {/snippet}
      </Accordion.Content>
    </Accordion.Item>
  {/each}
</Accordion.Root>
<button type="button" class="add" onclick={addRow}><Icon name="plus" size={16} /> Add {itemLabel}</button>

<style>
  span {
    flex: 1;
    overflow: hidden;
    text-align: start;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row {
    display: flex;
    flex-direction: column;
  }

  .danger {
    align-self: start;
  }

  .add {
    width: 100%;
  }
</style>
