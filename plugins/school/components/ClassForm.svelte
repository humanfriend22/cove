<!-- Makes a class, or changes one. A change of one that exists is saved at once -->
<script lang="ts">
  import {
    FROM,
    KIND_LABELS,
    KINDS,
    findOption,
    listCourses,
    listOptions,
    startFrom,
    type ClassValues,
    type School,
    type SchoolClass,
    type Source,
  } from '../classes.ts';
  import Icon from './Icon.svelte';
  import Select, { groupBySource } from './Select.svelte';

  interface Props {
    schoolClass: SchoolClass | undefined;
    records: School['data']['classes'];
    sources: Source[];
    close: string;
    onadd: (id: number) => void;
    onremove: () => void;
  }
  const { schoolClass, records, sources, close, onadd, onremove }: Props = $props();

  const ICONS = [
    'cpu',
    'clapperboard',
    'landmark',
    'chart-column',
    'calculator',
    'book-open',
    'flask-conical',
    'globe',
    'languages',
    'eighth-notes',
    'palette',
    'dumbbell',
  ];

  let draft = $state<ClassValues>({});
  let start = $state<string | null>(null);
  let isAsking = $state(false);
  let error = $state('');

  const values = $derived<ClassValues>(schoolClass ?? draft);
  const courses = $derived(listCourses(sources));
  const title = $derived(schoolClass ? (schoolClass.name ?? 'Without a name') : 'Add class');

  const change = (changes: ClassValues) => Object.assign(schoolClass ?? draft, changes);

  function startWith(key: string | null) {
    start = key;
    const option = findOption(sources, key);
    if (option) draft = { icon: draft.icon ?? null, ...startFrom(option) };
  }

  function rename(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const name = input.value.trim();
    // A class always has a name
    if (name) change({ name });
    else input.value = values.name ?? '';
  }

  async function run(work: () => Promise<void>) {
    error = '';
    try {
      await work();
    } catch (reason) {
      error = (reason as Error).message;
    }
  }

  const add = () => run(async () => onadd(await records.add({ ...draft, name: draft.name!.trim() })));

  const remove = () =>
    run(async () => {
      await records.remove(schoolClass!.id);
      onremove();
    });
</script>

<article>
  <header>
    <a class="back" href={close}><Icon name="chevron-left" size={16} />Back</a>
    <h1>{title}</h1>
    <a class="close" href={close} aria-label="Close" title="Close"><Icon name="x" /></a>
  </header>

  <form
    onsubmit={event => {
      event.preventDefault();
      if (!schoolClass) void add();
    }}
  >
    {#if !schoolClass && courses.length}
      <div>
        <label for="start">Start from</label>
        <Select id="start" label="Start from" value={start} groups={groupBySource(courses)} onchange={startWith} />
        <p class="small muted">Fills in everything below</p>
      </div>
    {/if}

    <div>
      <label for="name">Name</label>
      {#if schoolClass}
        <input id="name" value={schoolClass.name} onchange={rename} />
      {:else}
        <input id="name" bind:value={() => draft.name ?? '', name => (draft.name = name)} />
      {/if}
    </div>

    <div>
      <span class="label" id="icon">Icon</span>
      <div class="icons" role="group" aria-labelledby="icon">
        {#each ICONS as icon (icon)}
          <!-- Clicking the chosen one again takes it away -->
          <button
            type="button"
            aria-label={icon}
            title={icon}
            aria-pressed={values.icon === icon}
            onclick={() => change({ icon: values.icon === icon ? null : icon })}
          >
            <Icon name={icon} />
          </button>
        {/each}
      </div>
    </div>

    {#each KINDS as kind (kind)}
      <div>
        <label for={kind}>{KIND_LABELS[kind]}</label>
        <Select
          id={kind}
          label={KIND_LABELS[kind]}
          value={values[FROM[kind]]}
          groups={groupBySource(listOptions(sources, kind))}
          optional
          onchange={key => change({ [FROM[kind]]: key })}
        />
      </div>
    {/each}

    {#if schoolClass}
      <div>
        <label class="enabled">
          <input
            type="checkbox"
            checked={!schoolClass.disabled}
            onchange={() => (schoolClass.disabled = !schoolClass.disabled)}
          />
          Enabled
        </label>
        <p class="small muted">A disabled class is not shown, and its courses stop syncing.</p>
      </div>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    {#if !schoolClass}
      <button type="submit" disabled={!draft.name?.trim()}>Add class</button>
    {:else if isAsking}
      <div class="question" role="alert">
        <strong>Remove {schoolClass.name}?</strong>
        <p>Its assignments and grades stay. You can restore the class in Collections, in {records.label}.</p>
        <div class="answers">
          <button type="button" onclick={() => (isAsking = false)} {@attach node => node.focus()}>Keep</button>
          <button type="button" class="remove" onclick={remove}>Remove</button>
        </div>
      </div>
    {:else}
      <button type="button" class="ask" onclick={() => (isAsking = true)}>Remove class</button>
    {/if}
  </form>
</article>

<style>
  article {
    display: flex;
    flex-direction: column;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 1.5rem;
    min-height: 6.75rem;
    padding: 0.875rem 2rem 0.75rem;
    border-bottom: 1px solid var(--border);
  }

  h1 {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 1.5rem;
    line-height: 2rem;
  }

  .back {
    display: none;
  }

  .close {
    display: flex;
    padding: 0.5rem;
    color: var(--muted-foreground);
  }

  .close:hover {
    color: var(--primary);
  }

  form {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1.125rem;
    min-height: 0;
    padding: 1.5rem 2rem;
    overflow-y: auto;
  }

  form > * {
    flex: none;
    width: 100%;
    max-width: 26rem;
  }

  form > button {
    width: auto;
    align-self: flex-start;
  }

  label,
  .label {
    display: block;
    margin-bottom: 0.375rem;
    color: var(--heading);
    font-weight: 500;
  }

  form p {
    margin-top: 0.375rem;
  }

  input:not([type='checkbox']) {
    width: 100%;
    color: var(--heading);
  }

  .enabled {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .icons {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 0.25rem;
  }

  .icons button {
    height: 2.5rem;
    padding: 0;
    border-color: transparent;
  }

  .icons button:hover {
    background: var(--secondary);
  }

  .icons button[aria-pressed='true'] {
    border-color: var(--primary);
    color: var(--primary);
  }

  .ask {
    color: var(--destructive);
  }

  .ask:hover {
    border-color: var(--destructive);
  }

  .question {
    padding: 0.75rem;
    border: 1px solid var(--destructive);
    border-radius: var(--radius);
  }

  .question strong {
    color: var(--heading);
    font-weight: 500;
  }

  .answers {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }

  .remove,
  .remove:hover {
    border-color: var(--destructive);
    background: var(--destructive);
    color: var(--destructive-foreground);
    font-weight: 600;
  }

  @container (width < 44rem) {
    article {
      display: block;
      overflow-y: auto;
    }

    header {
      display: block;
      min-height: 0;
      padding: 0 1rem 0.875rem;
    }

    .back {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      height: 3.25rem;
      margin: 0 -1rem 0.75rem;
      padding: 0 1rem;
      border-bottom: 1px solid var(--border);
      color: inherit;
      text-decoration: none;
    }

    .close {
      display: none;
    }

    form {
      padding: 1rem;
      overflow: visible;
    }

    form > * {
      max-width: none;
    }
  }
</style>
