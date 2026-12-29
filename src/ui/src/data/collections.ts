import { createSubscriber } from 'svelte/reactivity';
import type { CollectionData, CollectionRecord, CoreToClient } from '#protocol/browser.ts';
import { follow, request } from './connection.svelte.ts';

const SAVE_DELAY_MS = 300;

// Shared by every widget on the page. Core sends its records while something on the page reads them
export class LiveCollection {
  readonly id: string;
  // Call it before reading, so that what reads is redrawn after a change.
  // $state would not do that for a collection that is first opened inside a $derived
  readonly track: () => void;
  #redraw = () => {};
  // What core has. Undefined before it arrives, null when the collection does not exist any more
  #records: Map<string, CollectionRecord> | null | undefined;
  // What the user changed and core has not accepted yet, by record id and field id
  readonly #edits = new Map<string, Record<string, unknown>>();
  #isSaving = false;

  constructor(id: string) {
    this.id = id;
    this.track = createSubscriber(redraw => {
      this.#redraw = redraw;
      return follow({ topic: 'collection', id });
    });
  }

  get isLoading() {
    return this.#records === undefined;
  }

  get isDeleted() {
    return this.#records === null;
  }

  replace(data: CollectionData | null) {
    this.#records = data ? new Map(data.records.map(record => [record.id, record])) : null;
    this.#redraw();
  }

  merge(records: CollectionRecord[]) {
    for (const record of records) {
      if (record.deletedBy === null) this.#records?.set(record.id, record);
      else this.#records?.delete(record.id);
    }
    this.#redraw();
  }

  // The records are copies
  read() {
    const records = [...(this.#records?.values() ?? [])];
    return records.map(record => ({ ...record, ...this.#edits.get(record.id) }));
  }

  change(record: string, field: string, value: unknown) {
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
      await request('collection.save', { id: this.id, records });
    } catch (error) {
      console.error('A change was not saved:', error);
    }
    this.#isSaving = false;
    // Core sends the saved records before its answer, so they are already in #records.
    // After a refusal the old values are still there
    this.#dropEdits(sent);
    this.#redraw();
    void this.save();
  }

  // Keeps what the user changed again during the save
  #dropEdits(sent: ReadonlyMap<string, Record<string, unknown>>) {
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

export function findCollection(id: string) {
  const collection = opened.get(id) ?? new LiveCollection(id);
  opened.set(id, collection);
  collection.track();
  return collection;
}

export const collectionHandlers: Pick<CoreToClient, 'collection.data' | 'collection.changed'> = {
  'collection.data'({ id, data }) {
    opened.get(id)?.replace(data);
  },
  'collection.changed'({ id, records }) {
    opened.get(id)?.merge(records);
  },
};
