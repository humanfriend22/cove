<script module lang="ts">
  import { service } from '@cove/sdk/builders';
  import { definePage, type Props } from '@cove/sdk/client';
  import { createSubscriber } from 'svelte/reactivity';
  import type { school } from '../school.ts';

  export const page = definePage({
    label: 'School',
    description: '',
    icon: 'graduation-cap',
    settings: {
      school: service<typeof school>('school', { label: 'School' }),
    },
  });

  // Also runs when Cove itself changes the address, such as by a click on the page's icon, unlike hashchange
  const trackAddress = createSubscriber(update => {
    navigation.addEventListener('currententrychange', update);
    return () => navigation.removeEventListener('currententrychange', update);
  });
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import ClassForm from '../components/ClassForm.svelte';
  import ClassStrip from '../components/ClassStrip.svelte';
  import Grades from '../components/Grades.svelte';
  import Groups from '../components/Groups.svelte';
  import List from '../components/List.svelte';
  import Modules from '../components/Modules.svelte';
  import Reader from '../components/Reader.svelte';
  import Row from '../components/Row.svelte';
  import Search from '../components/Search.svelte';
  import TaskRow from '../components/TaskRow.svelte';
  import {
    byName,
    distinct,
    isHeading,
    readEvents,
    readGrades,
    readModules,
    readSources,
    readTasks,
    type Entry,
    type Task,
  } from '../classes.ts';
  import { byLatest, describeDay, describeDue, groupByDay, groupByDue, isDone, isPast, readNow } from '../due.ts';
  import { linkTo, parsePlace, type Tab } from '../place.ts';

  const { school }: Props<typeof page> = $props();

  const place = $derived.by(() => {
    trackAddress();
    return parsePlace(location.hash);
  });

  const now = $derived(readNow());

  // Undefined while the service is not set up, though its type says otherwise
  const records = $derived(school.data.classes);
  const sources = $derived(readSources(school));
  const classes = $derived([...(records ?? [])].sort(byName));
  const enabled = $derived(classes.filter(({ disabled }) => !disabled));
  const schoolClass = $derived(enabled.find(({ id }) => id === place.class));

  // Of the open class, or of all. Two classes can use the same course
  const listed = $derived(schoolClass ? [schoolClass] : enabled);
  const tasks = $derived(readTasks(listed, sources));
  const grades = $derived(listed.map(one => ({ schoolClass: one, grades: readGrades(one, sources) })));
  const scores = $derived(
    distinct(
      grades.flatMap(({ grades }) => grades?.scores ?? []),
      ({ key }) => key,
    ).sort(byLatest),
  );
  const groups = $derived(
    groupByDue(
      tasks.filter(({ record }) => !isDone(record)),
      now,
    ),
  );
  const done = $derived(tasks.filter(({ record }) => isDone(record)).sort(byLatest));

  const modules = $derived(listed.flatMap(one => readModules(one, sources)));
  // Without those that have nothing to open
  const items = $derived(
    distinct(
      modules.flatMap(({ items }) => items.filter(item => !isHeading(item))),
      ({ key }) => key,
    ),
  );
  const events = $derived(schoolClass ? readEvents(schoolClass, sources) : []);
  const coming = $derived(events.filter(event => !isPast(event, now)));
  const past = $derived(events.filter(event => isPast(event, now)).reverse());

  const tabs = $derived.by(() => {
    const tabs: { tab: Tab | undefined; label: string }[] = [{ tab: undefined, label: 'Assignments' }];
    if (schoolClass && modules.length) tabs.push({ tab: 'modules', label: 'Modules' });
    if (events.length) tabs.push({ tab: 'calendar', label: 'Calendar' });
    tabs.push({ tab: 'grades', label: 'Grades' });
    return tabs;
  });
  // Another class may not have the tab that is in the address
  const tab = $derived(tabs.find(({ tab }) => tab === place.tab)?.tab);

  let query = $state<string>();
  const words = $derived(query?.trim().toLowerCase());
  const found = $derived.by(() => {
    if (!words) return;
    const isFound = ({ title }: Entry) => title?.toLowerCase().includes(words);
    const inAssignments = tasks.filter(isFound).sort(byLatest);
    // An item can be an assignment that is there already
    const keys = new Set(inAssignments.map(({ key }) => key));
    const inModules = items.filter(item => isFound(item) && !(item.task && keys.has(item.task.key)));
    return { tasks: inAssignments, items: inModules };
  });

  const inTab = $derived.by((): Entry[] => {
    if (tab === 'modules') return items;
    if (tab === 'calendar') return [...coming, ...past];
    if (tab === 'grades') return scores;
    return [...groups.flatMap(({ entries }) => entries), ...done];
  });
  const find = (key: string | null | undefined) =>
    key ? [...inTab, ...tasks, ...scores, ...items, ...events].find(entry => entry.key === key) : undefined;

  // A School service for another school can be on the same device
  const storageKey = $derived(`school ${records?.id}`);
  const lastItemKey = $derived(`${storageKey} ${place.class} item`);

  // What was open when something was ticked. Until the user goes elsewhere, it stays
  let kept = $state<string>();
  $effect(() => {
    void place;
    kept = undefined;
  });
  // What the user picked, or else where they stopped or the first in the list
  const open = $derived(
    find(place.item) ??
      find(kept) ??
      (tab === 'modules' ? find(localStorage.getItem(lastItemKey)) : undefined) ??
      inTab[0],
  );
  $effect(() => {
    if (tab === 'modules' && open?.kind === 'item' && open.key === place.item)
      localStorage.setItem(lastItemKey, open.key);
  });

  // Previous and Next follow the list on the left, which may not have what is open
  const inList = $derived(found ? [...found.tasks, ...found.items] : inTab);
  const index = $derived(inList.findIndex(({ key }) => key === open?.key));

  const link = (entry: Entry) => linkTo({ class: place.class, tab, item: entry.key });

  let columns = $state<HTMLElement>();
  async function step(entry: Entry) {
    // In place of the one before, so that Back does not go through all of them
    location.replace(link(entry));
    await tick();
    columns?.querySelector('.row.isOpen')?.scrollIntoView({ block: 'nearest' });
  }

  function mark(task: Task) {
    // It may move to Done, and then another one is first in the list
    kept = open?.key;
    task.record.done = !task.record.done;
  }

  const stripKey = $derived(`${storageKey} strip`);
  let isStripOpen = $state(untrack(() => localStorage.getItem(stripKey) === 'open'));
  function openStrip(isOpen: boolean) {
    isStripOpen = isOpen;
    localStorage.setItem(stripKey, isOpen ? 'open' : 'closed');
  }

  let wantsEditing = $state(untrack(() => !classes.length));
  const isEditing = $derived(wantsEditing || place.edit !== undefined || !classes.length);
  const edited = $derived(classes.find(({ id }) => id === place.edit));
  const isInForm = $derived(place.edit === 'new' || edited !== undefined);

  function edit(isEditing: boolean) {
    wantsEditing = isEditing;
    if (!isEditing && place.edit !== undefined) location.hash = linkTo({ ...place, edit: undefined });
  }
</script>

{#if records}
  <div class="school">
    <div
      class={['columns', { isStripOpen: isStripOpen || isEditing, isEditing, isReading: isInForm || place.item }]}
      bind:this={columns}
    >
      <ClassStrip
        {classes}
        {place}
        isOpen={isStripOpen || isEditing}
        {isEditing}
        ontoggle={() => {
          openStrip(!(isStripOpen || isEditing));
          edit(false);
        }}
        onedit={edit}
      />

      <List title={schoolClass?.name ?? 'All classes'} {place} {tab} {tabs} bind:query>
        {#if found}
          <Search {found} {now} open={open?.key} showsClass={!schoolClass} {link} ontick={mark} />
        {:else if tab === 'modules'}
          <Modules {modules} {now} open={open?.key} {link} />
        {:else if tab === 'calendar'}
          <Groups groups={groupByDay(coming, now)} empty="Nothing is coming up" over={past} overLabel="Past">
            {#snippet row(event, isInGroup)}
              <Row name={event.title} href={link(event)} isOpen={event.key === open?.key}>
                <span class="small muted">
                  {isInGroup ? describeDue(event.date, now, event.isAllDay) : describeDay(event.date, now)}
                </span>
              </Row>
            {/snippet}
          </Groups>
        {:else if tab === 'grades'}
          <Grades classes={grades} isAll={!schoolClass} {scores} {now} open={open?.key} {link} />
        {:else}
          <Groups
            {groups}
            empty={done.length ? 'Nothing to do' : 'No assignments'}
            colors={{ Missing: 'error', Today: 'warning' }}
            over={done}
            overLabel="Done"
          >
            {#snippet row(task, isInGroup)}
              <TaskRow
                {task}
                date={(isInGroup ? describeDue : describeDay)(task.record.due, now)}
                href={link(task)}
                isOpen={task.key === open?.key}
                showsClass={!schoolClass}
                ontick={mark}
              />
            {/snippet}
          </Groups>
        {/if}
      </List>

      {#if isInForm}
        {#key place.edit}
          <ClassForm
            schoolClass={edited}
            {records}
            {sources}
            close={linkTo({ ...place, edit: undefined })}
            onadd={id => (location.hash = linkTo({ class: id }))}
            onremove={() => location.replace(linkTo({ tab: place.tab }))}
          />
        {/key}
      {:else if open}
        <Reader
          entry={open}
          previous={inList[index - 1]}
          next={index === -1 ? undefined : inList[index + 1]}
          {now}
          back={linkTo({ ...place, item: undefined })}
          onstep={step}
          ontick={mark}
        />
      {:else}
        <div></div>
      {/if}
    </div>
  </div>
{:else}
  <p class="notSetUp muted">School is not set up yet. Choose a collection for its classes in Settings.</p>
{/if}

<style>
  .school {
    container-type: inline-size;
    width: 100%;
  }

  .columns {
    display: grid;
    grid-template-columns: 3.5rem 24rem minmax(0, 1fr);
    height: calc(100dvh - var(--bar-height, 0px));
    transition: grid-template-columns 180ms ease-out;
  }

  .columns.isStripOpen {
    grid-template-columns: 13.5rem 24rem minmax(0, 1fr);
  }

  .columns > :global(*) {
    min-width: 0;
    min-height: 0;
  }

  .columns > :global(* + *) {
    border-left: 1px solid var(--border);
  }

  .notSetUp {
    padding: 1rem;
  }

  /* No room for the names beside the list, so while editing they take its place */
  @container (width < 64rem) {
    .columns,
    .columns.isStripOpen {
      grid-template-columns: 3.5rem 20rem minmax(0, 1fr);
    }

    .columns.isEditing {
      grid-template-columns: 13.5rem minmax(0, 1fr);
    }

    .isEditing > :global(section) {
      display: none;
    }
  }

  /* One thing at a time, with the classes above the list */
  @container (width < 44rem) {
    .columns,
    .columns.isStripOpen,
    .columns.isEditing {
      display: flex;
      flex-direction: column;
    }

    .columns > :global(* + *) {
      border-left: 0;
    }

    .columns > :global(nav) {
      flex: none;
      border-bottom: 1px solid var(--border);
    }

    .columns > :global(section),
    .columns > :global(article),
    .isEditing > :global(nav) {
      flex: 1;
      border: 0;
    }

    .columns:not(.isReading) > :global(:last-child),
    .isReading > :global(:is(nav, section)) {
      display: none;
    }
  }
</style>
