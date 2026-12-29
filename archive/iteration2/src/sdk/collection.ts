import { CoveError } from './errors.ts';
import type { PluginToCore } from './protocol.ts';
import { request, setCoreToPluginNotificationHandler } from './transport.ts';
import type { CollectionRecord, CollectionShape, CollectionValues } from './types.ts';

const collections = new Map<string, Collection<any>>();
const buildRegistryKey = (instanceId: string | undefined, key: string) => `${instanceId ?? ''}/${key}`;

export function collection<const T extends CollectionShape>(key: string, shape: T, instanceId?: string): Collection<T> {
  const existing = collections.get(buildRegistryKey(instanceId, key));
  if (!existing) {
    const created = new Collection(key, shape, instanceId);
    collections.set(buildRegistryKey(instanceId, key), created);
    return created;
  }

  if (JSON.stringify(shape) !== JSON.stringify(existing.shape))
    throw new CoveError('invalid_shape', `collection "${key}" is already defined with a different shape`);

  return existing;
}

export function deleteCollections(instanceId: string) {
  for (const [key, handle] of collections) if (handle.instanceId === instanceId) collections.delete(key);
}

export class Collection<T extends CollectionShape> {
  readonly key: string;
  readonly shape: T;
  readonly instanceId: string | undefined;

  readonly #changeHandlers = new Set<(ids: string[]) => unknown>();

  /**
   * Routes a raw change event to the right collection
   * @param instanceId the instance the collection belongs to, none for a plugin-level collection
   * @param key the collection's key
   * @param ids the record ids that changed
   */
  static handleChange(instanceId: string | undefined, key: string, ids: string[]) {
    const collection = collections.get(buildRegistryKey(instanceId, key));
    if (collection) for (const handler of collection.#changeHandlers) void handler(ids);
  }

  constructor(key: string, shape: T, instanceId?: string) {
    this.key = key;
    this.shape = shape;
    this.instanceId = instanceId;
  }

  #opened = false;
  get opened() {
    return this.#opened;
  }

  #opening: Promise<void> | null = null;
  open() {
    this.#opening ??= (async () => {
      await request('collection.open', { key: this.key, shape: this.shape }, { instanceId: this.instanceId });
      await request('collection.subscribe', { key: this.key }, { instanceId: this.instanceId });
      this.#opened = true;
    })().catch(error => {
      this.#opening = null;
      throw error;
    });
    return this.#opening;
  }

  #assertOpened() {
    if (!this.#opened) throw new CoveError('not_opened');
  }

  async add(record: Partial<CollectionValues<T>>) {
    this.#assertOpened();
    const id = crypto.randomUUID();
    await this.set(id, record);
    return id;
  }

  async set(id: string, record: Partial<CollectionValues<T>>) {
    this.#assertOpened();
    await request(
      'data.write',
      { collection: this.key, records: [{ ...record, id }] as never },
      { instanceId: this.instanceId },
    );
  }

  async remove(id: string) {
    this.#assertOpened();
    await request('data.delete', { collection: this.key, ids: [id] }, { instanceId: this.instanceId });
  }

  async get(id: string) {
    this.#assertOpened();
    return (await request(
      'data.get',
      { collection: this.key, id },
      { instanceId: this.instanceId },
    )) as CollectionRecord<T> | null;
  }

  async query(options: Pick<PluginToCore['data.query'][0], 'limit'> = {}) {
    this.#assertOpened();
    const page = await request('data.query', { collection: this.key, ...options }, { instanceId: this.instanceId });
    return page.records as unknown as CollectionRecord<T>[];
  }

  on(event: 'change', handler: (ids: string[]) => unknown) {
    this.#changeHandlers.add(handler);
    return () => void this.#changeHandlers.delete(handler);
  }
}

setCoreToPluginNotificationHandler(message => {
  if (message.method === 'collection.changed')
    Collection.handleChange(message.instanceId, message.payload.key, message.payload.ids);
});
