<script lang="ts">
  import type { SavedCollection } from '@cove/sdk/builders';
  import { cove, follow } from '../data/connection.svelte.ts';
  import {
    fromLocalTime,
    matchFields,
    toLocalTime,
    type SettingDefinitions,
    type SettingValues,
  } from '../data/settings.ts';
  import Field from './Field.svelte';
  import Select from './Select.svelte';
  import SwitchField from './SwitchField.svelte';

  interface Props {
    definitions: SettingDefinitions;
    values: SettingValues;
    // Only those typed in this form
    secrets?: Record<string, string | null>;
    savedSecrets?: string[];
    // The plugin whose services can be chosen
    plugin: string;
    // The service this form is for, which cannot use itself
    service?: string | undefined;
    // The setting that has a problem
    invalid?: string | null | undefined;
  }
  let {
    definitions,
    values = $bindable(),
    secrets = $bindable({}),
    savedSecrets = [],
    plugin,
    service,
    invalid,
  }: Props = $props();

  const formId = $props.id();

  $effect(() => {
    const needsCollections = Object.values(definitions).some(({ kind }) => kind === 'collection');
    if (needsCollections) return follow({ topic: 'collections' });
  });

  const servicesOf = (type: string) =>
    cove.services
      .filter(({ id, ...info }) => {
        return info.plugin.id === plugin && info.type.id === type && id !== service;
      })
      .map(({ id, label }) => ({ value: id, label }));

  // Replaces the whole object, so whoever binds to it is told of every change
  function change(name: string, value: unknown) {
    values = { ...values, [name]: value };
  }

  function chooseCollection(name: string, id: string | undefined) {
    const setting = definitions[name];
    const collection = cove.collections?.find(collection => collection.id === id);
    change(
      name,
      collection && setting?.kind === 'collection'
        ? matchFields(setting.shape, collection)
        : undefined,
    );
  }

  function chooseField(name: string, field: string, id: string | undefined) {
    const saved = values[name] as SavedCollection;
    const { [field]: _, ...others } = saved.fieldMap;
    change(name, { ...saved, fieldMap: id ? { ...others, [field]: id } : others });
  }

  function typeSecret(name: string, text: string) {
    const { [name]: _, ...others } = secrets;
    secrets = text ? { ...others, [name]: text } : others;
  }
</script>

{#each Object.entries(definitions) as [name, setting] (name)}
  {const id = $derived(`${formId}-${name}`)}
  {const label = $derived(setting.label ?? name)}
  {const isInvalid = $derived(invalid === name)}
  {#snippet input()}
    {#if setting.kind === 'secret'}
      <input
        {id}
        type="password"
        autocomplete="off"
        placeholder={savedSecrets.includes(name) ? '•••••••••••••' : ''}
        aria-invalid={isInvalid}
        value={secrets[name] ?? ''}
        oninput={event => typeSecret(name, event.currentTarget.value)}
      />
    {:else if setting.kind === 'select'}
      <Select
        {id}
        {label}
        value={values[name] as string | undefined}
        options={(setting.choices ?? []).map(value => ({ value, label: value }))}
        optional={setting.optional ?? false}
        invalid={isInvalid}
        onchange={value => change(name, value)}
      />
    {:else if setting.kind === 'service'}
      {const options = $derived(servicesOf(setting.type))}
      {#if options.length || values[name]}
        <Select
          {id}
          {label}
          value={values[name] as string | undefined}
          {options}
          optional={setting.optional ?? false}
          invalid={isInvalid}
          onchange={value => change(name, value)}
        />
      {:else}
        <p class="hint">There is none yet.</p>
      {/if}
    {:else if setting.kind === 'collection'}
      {const saved = $derived(values[name] as SavedCollection | undefined)}
      {const collection = $derived(cove.collections?.find(({ id }) => id === saved?.id))}
      {#if cove.collections?.length || saved}
        <Select
          {id}
          {label}
          value={saved?.id}
          options={(cove.collections ?? []).map(({ id, label }) => ({ value: id, label }))}
          optional={setting.optional ?? false}
          invalid={isInvalid}
          onchange={id => chooseCollection(name, id)}
        />
      {:else if cove.collections}
        <p class="hint">You have no collections yet.</p>
      {/if}
      {#if saved && collection}
        <div class="fields">
          {#each Object.entries(setting.shape) as [field, { kind, label = field }] (field)}
            <span class="name">{label}</span>
            <Select
              {label}
              value={saved.fieldMap[field]}
              options={collection.fields
                .filter(field => field.kind === kind)
                .map(({ id, label }) => ({ value: id, label }))}
              optional
              onchange={id => chooseField(name, field, id)}
            />
          {/each}
        </div>
      {/if}
    {:else if setting.kind === 'number'}
      <input
        {id}
        type="number"
        step="any"
        aria-invalid={isInvalid}
        bind:value={() => values[name], value => change(name, value)}
      />
    {:else if setting.kind === 'date'}
      <input
        {id}
        type="date"
        aria-invalid={isInvalid}
        bind:value={() => values[name], value => change(name, value)}
      />
    {:else if setting.kind === 'datetime'}
      <input
        {id}
        type="datetime-local"
        aria-invalid={isInvalid}
        value={toLocalTime(values[name])}
        onchange={event => change(name, fromLocalTime(event.currentTarget.value))}
      />
    {:else}
      <input
        {id}
        type="text"
        autocomplete="off"
        aria-invalid={isInvalid}
        bind:value={() => values[name], value => change(name, value)}
      />
    {/if}
  {/snippet}

  {#if setting.kind === 'boolean'}
    <SwitchField
      {label}
      bind:checked={() => values[name] === true, checked => change(name, checked)}
    />
  {:else}
    <Field for={id} {label} optional={setting.optional}>{@render input()}</Field>
  {/if}
{/each}

<style>
  @layer cove {
    .hint {
      color: var(--muted-foreground);
    }

    .fields {
      display: grid;
      grid-template-columns: 5.5rem minmax(0, 1fr);
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }

    .name {
      display: block;
      overflow: hidden;
      color: var(--muted-foreground);
      text-overflow: ellipsis;
    }

    .name::first-letter {
      text-transform: uppercase;
    }
  }
</style>
