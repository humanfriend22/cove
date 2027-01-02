import { createSubscriber } from 'svelte/reactivity';
import type { CollectionData, CollectionRecord, CoreToClient, FieldInfo } from '#protocol/browser.ts';
import { cove, follow, request } from './cove.svelte.ts';
import { showError } from './notices.svelte.ts';

const SAVE_DELAY_MS = 300;

// Shared by every widget on the page. Core sends its records while something on the page reads them
export class LiveCollection {
  readonly id: string;
  readonly withDeleted: boolean;
  // Call it before reading, so that what reads is redrawn after a change.
  // $state would not do that for a collection that is first opened inside a $derived
  readonly track: () => void;
  #redraw = () => {};
  label = '';
  fields: readonly FieldInfo[] = [];
  // What core has. Undefined before it arrives, null when the collection does not exist any more
  #records: Map<number, CollectionRecord> | null | undefined;
  #isLoadingMore = false;
  // The last record of the batch, and whether there are older ones in core
  #oldest = 0;
  #hasMore = false;
  // What the user changed and core has not accepted yet, by record id and field id
  readonly #edits = new Map<number, Record<string, unknown>>();
  #isSaving = false;

  constructor(id: string, withDeleted: boolean) {
    this.id = id;
    this.withDeleted = withDeleted;
    this.track = createSubscriber(redraw => {
      this.#redraw = redraw;
      return follow({ topic: 'collection', id, ...(withDeleted && { withDeleted }) });
    });
  }

  get isLoading() {
    return this.#records === undefined;
  }

  get isDeleted() {
    return this.#records === null;
  }

  replace(data: CollectionData | null) {
    this.label = data?.label ?? '';
    this.fields = data?.fields ?? [];
    this.#records = data ? new Map(data.records.map(record => [record.id, record])) : null;
    this.#oldest = data?.records.at(-1)?.id ?? 0;
    this.#hasMore = data?.hasMore ?? false;
    this.#redraw();
  }

  async loadMore() {
    const records = this.#records;
    if (!records || !this.#hasMore || this.#isLoadingMore) return;
    this.#isLoadingMore = true;
    try {
      const batch = await request('records.query', {
        collection: this.id,
        after: this.#oldest,
        withDeleted: this.withDeleted,
      });
      // Everything may have been sent again meanwhile
      if (this.#records === records) {
        for (const record of batch.records) records.set(record.id, record);
        this.#oldest = batch.records.at(-1)?.id ?? this.#oldest;
        this.#hasMore = batch.hasMore;
      }
      // Also when this batch is not used, or what loads the next one would not be called again
      this.#redraw();
    } catch (error) {
      console.error('Older records were not loaded:', error);
    }
    this.#isLoadingMore = false;
  }

  merge(records: CollectionRecord[]) {
    for (const record of records) {
      // One that is older than what is loaded comes with a later batch
      if (this.#hasMore && record.id < this.#oldest) continue;
      if (record.deletedBy === null || this.withDeleted) this.#records?.set(record.id, record);
      else this.#records?.delete(record.id);
    }
    this.#redraw();
  }

  // Newest first. The records are copies
  read() {
    const records = [...(this.#records?.values() ?? [])].sort((a, b) => b.id - a.id);
    return records.map(record => ({ ...record, ...this.#edits.get(record.id) }));
  }

  change(record: number, field: string, value: unknown) {
    this.#edits.set(record, { ...this.#edits.get(record), [field]: value });
    this.#redraw();
    saveSoon();
  }

  async save() {
    if (this.#isSaving || !this.#edits.size) return;
    this.#isSaving = true;
    const sent = new Map(this.#edits);
    const records = [...sent].map(([id, values]) => ({ ...values, id }));
    try {
      await request('records.save', { collection: this.id, records });
    } catch (error) {
      showError(`A change was not saved. ${(error as Error).message}`);
    }
    this.#isSaving = false;
    // Core sends the saved records before its answer, so they are already in #records.
    // After a refusal the old values are still there
    this.#dropEdits(sent);
    this.#redraw();
    void this.save();
  }

  // Keeps what the user changed again during the save
  #dropEdits(sent: ReadonlyMap<number, Record<string, unknown>>) {
    for (const [id, values] of sent) {
      const left = Object.entries(this.#edits.get(id) ?? {}).filter(
        ([field, value]) => !Object.hasOwn(values, field) || values[field] !== value,
      );
      if (left.length) this.#edits.set(id, Object.fromEntries(left));
      else this.#edits.delete(id);
    }
  }
}

const opened = new Map<string, LiveCollection>();

function saveAll() {
  for (const collection of opened.values()) void collection.save();
}

let timer: number | undefined;
function saveSoon() {
  clearTimeout(timer);
  timer = window.setTimeout(saveAll, SAVE_DELAY_MS);
}

// The tab may be about to close
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveAll();
});

const keyOf = (id: string, withDeleted = false) => (withDeleted ? `${id} withDeleted` : id);

// The first of "Books", "Books 2" and so on that no collection has
export function findFreeLabel(wanted: string) {
  const taken = new Set(cove.collections?.map(({ label }) => label));
  let label = wanted;
  for (let number = 2; taken.has(label); number++) label = `${wanted} ${number}`;
  return label;
}

export function findCollection(id: string, withDeleted = false) {
  const key = keyOf(id, withDeleted);
  const collection = opened.get(key) ?? new LiveCollection(id, withDeleted);
  opened.set(key, collection);
  collection.track();
  return collection;
}

export const collectionHandlers: Pick<CoreToClient, 'collection.data' | 'collection.changed'> = {
  'collection.data'({ id, withDeleted, data }) {
    opened.get(keyOf(id, withDeleted))?.replace(data);
  },
  'collection.changed'({ id, records }) {
    for (const withDeleted of [false, true]) opened.get(keyOf(id, withDeleted))?.merge(records);
  },
};
