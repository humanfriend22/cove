<!-- The classes as icons, which open to show names, and where they are edited -->
<script lang="ts">
  import type { SchoolClass } from '../classes.ts';
  import { linkTo, type Place } from '../place.ts';
  import Icon from './Icon.svelte';

  interface Props {
    classes: SchoolClass[];
    place: Place;
    isOpen: boolean;
    isEditing: boolean;
    ontoggle: () => void;
    onedit: (isEditing: boolean) => void;
  }
  const { classes, place, isOpen, isEditing, ontoggle, onedit }: Props = $props();

  const toggleLabel = $derived(isOpen ? 'Hide class names' : 'Show class names');
  const editLabel = $derived(isEditing ? 'Done editing' : 'Edit classes');
</script>

<nav class={{ isOpen, isEditing }} aria-label="Classes">
  {#if classes.length}
    <button
      type="button"
      class="toggle"
      aria-label={toggleLabel}
      title={toggleLabel}
      aria-expanded={isOpen}
      onclick={ontoggle}
    >
      <Icon name="panel-left" />
      <span class="name">Hide names</span>
    </button>
  {:else}
    <p>Add the classes you want to see.</p>
  {/if}

  {#if classes.length}
    <a
      href={linkTo({ tab: place.tab })}
      aria-label="All classes"
      title="All classes"
      aria-current={place.class === undefined && place.edit === undefined ? 'page' : undefined}
    >
      <Icon name="list-checks" />
      <span class="name">All classes</span>
    </a>
  {/if}

  {#if isEditing}
    {#each classes as schoolClass (schoolClass.id)}
      <div class={['edited', { isDisabled: schoolClass.disabled }]}>
        <a
          href={linkTo({ ...place, edit: schoolClass.id })}
          aria-current={place.edit === schoolClass.id ? 'page' : undefined}
        >
          <Icon name={schoolClass.icon} label={schoolClass.name} />
          <span class="name">{schoolClass.name}</span>
        </a>
        <input
          type="checkbox"
          title={schoolClass.disabled ? 'Disabled' : 'Enabled'}
          aria-label="Enabled: {schoolClass.name}"
          checked={!schoolClass.disabled}
          onchange={() => (schoolClass.disabled = !schoolClass.disabled)}
        />
      </div>
    {/each}
    <a href={linkTo({ ...place, edit: 'new' })} aria-current={place.edit === 'new' ? 'page' : undefined}>
      <Icon name="plus" />
      <span class="name">Add class</span>
    </a>
  {:else}
    {#each classes.filter(({ disabled }) => !disabled) as schoolClass (schoolClass.id)}
      <a
        href={linkTo({ class: schoolClass.id, tab: place.tab })}
        aria-label={schoolClass.name}
        title={schoolClass.name}
        aria-current={place.class === schoolClass.id ? 'page' : undefined}
      >
        <Icon name={schoolClass.icon} label={schoolClass.name} />
        <span class="name">{schoolClass.name}</span>
      </a>
    {/each}
  {/if}

  {#if classes.length}
    <button type="button" class="edit" aria-label={editLabel} title={editLabel} onclick={() => onedit(!isEditing)}>
      <Icon name={isEditing ? 'check' : 'pencil'} />
      <span class="name">{editLabel}</span>
    </button>
  {/if}
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.5rem;
    overflow-y: auto;
  }

  /* As in Cove's sidebar, so that the icons line up with it */
  nav > a,
  .edited > a,
  .toggle,
  .edit {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.75rem;
    width: 100%;
    height: 2.5rem;
    padding: 0 0.6875rem;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius);
    color: var(--muted-foreground);
    text-decoration: none;
    white-space: nowrap;
  }

  nav > a:hover,
  .edited > a:hover,
  .toggle:hover,
  .edit:hover {
    background: var(--secondary);
    color: var(--heading);
  }

  a[aria-current] {
    background: var(--accent);
    color: var(--accent-foreground);
  }

  a:focus-visible,
  button:focus-visible {
    outline-offset: -2px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
  }

  nav:not(.isOpen) :is(.name, .edit) {
    display: none;
  }

  p {
    padding: 0.5rem 0.6875rem;
  }

  .edited {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-right: 0.5rem;
  }

  .edited > a {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .isDisabled > a {
    opacity: 0.5;
  }

  .edit {
    margin-top: auto;
  }

  /* There is no room for the names, except while editing */
  @container (width < 64rem) {
    .toggle,
    nav:not(.isEditing) .name {
      display: none;
    }

    nav:not(.isOpen) .edit {
      display: flex;
    }
  }

  @container (width < 44rem) {
    nav:not(.isEditing) {
      flex-direction: row;
      justify-content: space-between;
      padding: 0.25rem 0.5rem;
      overflow-x: auto;
    }

    nav:not(.isEditing) > :is(a, .edit) {
      justify-content: center;
      width: 3.5rem;
      height: 2.75rem;
      margin: 0;
      padding: 0;
    }

    .isEditing > a,
    .edited > a,
    .isEditing > .edit {
      height: 2.75rem;
    }

    input {
      width: 1.25rem;
      height: 1.25rem;
    }
  }
</style>
