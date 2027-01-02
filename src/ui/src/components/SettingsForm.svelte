<script lang="ts">
  import type { SavedCollection, Shape } from '@cove/sdk/builders';
  import type { CollectionInfo } from '#protocol/browser.ts';
  import { hasCollection } from '#protocol/settings.ts';
  import { findFreeLabel } from '../data/collections.ts';
  import { cove, follow, request } from '../data/cove.svelte.ts';
  import { matchFields, type SettingDefinitions, type SettingValues } from '../data/settings.ts';
  import { capitalize, countOf, fromDateTimeInput, Task, toDateTimeInput } from '../data/utils.svelte.ts';
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import ListSetting from './ListSetting.svelte';
  import PictureInput from './PictureInput.svelte';
  import Select from './Select.svelte';
  import SwitchField from './SwitchField.svelte';

  interface Props {
    definitions: SettingDefinitions;
    values: SettingValues;
    // Only those typed in this form
    secrets?: Record<string, string | null>;
    savedSecrets?: string[];
    // The plugin whose services can be chosen. Null for Cove's own widgets
    plugin: string | null;
    // The service this form is for, which cannot use itself
    service?: string | undefined;
    // Whether it offers to make a collection, or fields that one lacks. Cards only pick from what there is
    canCreate?: boolean;
    // The path of the setting that has a problem
    invalid?: string | null | undefined;
    // For a row whose title is already the collection's name
    hidesLabel?: boolean;
  }
  let {
    definitions,
    values = $bindable(),
    secrets = $bindable({}),
    savedSecrets = [],
    plugin,
    service,
    canCreate = false,
    invalid,
    hidesLabel = false,
  }: Props = $props();

  const formId = $props.id();
  const task = new Task();

  $effect(() => {
    if (Object.values(definitions).some(hasCollection)) return follow({ topic: 'collections' });
  });

  const toOption = ({ id, label }: { id: string; label: string }) => ({ value: id, label });

  const findServices = (type: string) =>
    cove.services.filter(info => info.plugin.id === plugin && info.type.id === type && info.id !== service);

  // Replaces the whole object, so whoever binds to it is told of every change
  function changeSetting(name: string, value: unknown) {
    values = { ...values, [name]: value };
  }

  function chooseCollection(name: string, id: string | undefined) {
    const setting = definitions[name];
    const collection = cove.collections?.find(collection => collection.id === id);
    const isFound = collection && setting?.kind === 'collection';
    changeSetting(name, isFound ? matchFields(setting.shape, collection) : undefined);
  }

  function chooseField(name: string, field: string, id: string | undefined) {
    const saved = values[name] as SavedCollection;
    const { [field]: _, ...others } = saved.fieldMap;
    changeSetting(name, { ...saved, fieldMap: id ? { ...others, [field]: id } : others });
  }

  // After the setting: dailyForecast becomes "Daily forecast"
  function suggestLabel(name: string) {
    const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return findFreeLabel(capitalize(words));
  }

  const createCollection = (name: string, label: string, shape: Shape) =>
    task.run(async () => changeSetting(name, await request('collection.create', { label, shape })));

  // Those that are not matched, or whose match was deleted or changed its type
  const findMissingFields = (shape: Shape, { fieldMap }: SavedCollection, { fields }: CollectionInfo) =>
    Object.entries(shape).filter(([name, { kind }]) => !fields.some(f => f.id === fieldMap[name] && f.kind === kind));

  const createFields = (name: string, id: string, missing: [string, Shape[string]][]) =>
    task.run(async () => {
      const { timeZone: timezone } = Intl.DateTimeFormat().resolvedOptions();
      for (const [field, { kind, label = field, choices }] of missing) {
        const values = { label, kind, ...(choices && { choices }) };
        const created = await request('collection.saveField', { id, ...values, timezone });
        chooseField(name, field, created.field);
      }
    });

  function typeSecret(name: string, text: string) {
    const { [name]: _, ...others } = secrets;
    secrets = text ? { ...others, [name]: text } : others;
  }
</script>

{#each Object.entries(definitions) as [name, setting] (name)}
  {const id = $derived(`${formId}-${name}`)}
  {const label = $derived(setting.label ?? name)}
  {const isInvalid = $derived(invalid === name)}
  {const value = $derived(values[name])}

  {#snippet select(
    chosen: string | undefined,
    options: { value: string; label: string }[],
    onchange: (value: string | undefined) => void,
  )}
    <Select {id} {label} value={chosen} {options} optional={setting.optional ?? false} invalid={isInvalid} {onchange} />
  {/snippet}

  {#if setting.kind === 'boolean'}
    <SwitchField {label} bind:checked={() => value === true, checked => changeSetting(name, checked)} />
  {:else}
    <Field
      for={setting.kind === 'list' ? undefined : id}
      label={hidesLabel ? undefined : label}
      optional={setting.optional}
    >
      {#if setting.kind === 'select'}
        {const options = $derived((setting.choices ?? []).map(value => ({ value, label: value })))}
        {@render select(value as string | undefined, options, value => changeSetting(name, value))}
      {:else if setting.kind === 'service'}
        {const services = $derived(findServices(setting.type))}
        {#if services.length || value}
          {@render select(value as string | undefined, services.map(toOption), value => changeSetting(name, value))}
        {:else}
          <p class="muted">There is none yet.</p>
        {/if}
      {:else if setting.kind === 'collection'}
        {const saved = $derived(value as SavedCollection | undefined)}
        {const collection = $derived(cove.collections?.find(({ id }) => id === saved?.id))}
        {#if cove.collections?.length || saved}
          {@render select(saved?.id, (cove.collections ?? []).map(toOption), id => chooseCollection(name, id))}
        {:else if cove.collections && !canCreate}
          <p class="muted">You have no collections yet.</p>
        {/if}
        {#if canCreate && cove.collections && !collection}
          {const label = $derived(suggestLabel(name))}
          <button
            type="button"
            class="create"
            disabled={task.isBusy}
            onclick={() => createCollection(name, label, setting.shape)}
          >
            <Icon name="plus" size={16} /> Create collection “{label}”
          </button>
        {/if}
        {#if saved && collection}
          <div class="field-map">
            {#each Object.entries(setting.shape) as [field, { kind, label = field }] (field)}
              <span class="muted">{label}</span>
              <Select
                {label}
                value={saved.fieldMap[field]}
                options={collection.fields.filter(field => field.kind === kind).map(toOption)}
                optional
                onchange={id => chooseField(name, field, id)}
              />
            {/each}
          </div>
          {const missing = $derived(findMissingFields(setting.shape, saved, collection))}
          {#if canCreate && missing.length}
            <button
              type="button"
              class="create"
              disabled={task.isBusy}
              onclick={() => createFields(name, saved.id, missing)}
            >
              <Icon name="plus" size={16} /> Create {countOf(missing.length, 'missing field')}
            </button>
          {/if}
        {/if}
      {:else if setting.kind === 'list'}
        <div role="group" aria-label={label}>
          <ListSetting
            {setting}
            value={(value as unknown[] | undefined) ?? []}
            {plugin}
            {service}
            {canCreate}
            invalid={invalid?.startsWith(`${name}.`) ? invalid.slice(name.length + 1) : undefined}
            onchange={rows => changeSetting(name, rows)}
          />
        </div>
      {:else if setting.kind === 'picture'}
        <PictureInput {id} value={value as string | undefined} onchange={value => changeSetting(name, value)} />
      {:else if setting.kind === 'secret'}
        <input
          {id}
          type="password"
          autocomplete="off"
          placeholder={savedSecrets.includes(name) ? '•••••••••••••' : ''}
          aria-invalid={isInvalid}
          value={secrets[name] ?? ''}
          oninput={event => typeSecret(name, event.currentTarget.value)}
        />
      {:else if setting.kind === 'datetime'}
        <input
          {id}
          type="datetime-local"
          aria-invalid={isInvalid}
          value={value ? toDateTimeInput(value as string) : ''}
          onchange={({ currentTarget: { value } }) => changeSetting(name, value ? fromDateTimeInput(value) : undefined)}
        />
      {:else}
        <!-- The kinds that are left, text, number and date, are also types of input -->
        <input
          {id}
          type={setting.kind}
          step="any"
          autocomplete="off"
          aria-invalid={isInvalid}
          bind:value={() => value, value => changeSetting(name, value)}
        />
      {/if}
    </Field>
  {/if}
{/each}
{#if task.error}<p class="error" role="alert">{task.error}</p>{/if}

<style>
  .create {
    width: 100%;
  }

  .field-map {
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr);
    align-items: center;
  }

  span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
