import type {
  CollectionSetting,
  Field,
  HasCollection,
  ListSetting,
  RecordOf,
  SecretSetting,
  ServiceSettingOf,
  Setting,
  Shape,
} from '../builders/index.ts';

type Settings = Record<string, Setting>;

// Called from the browser too, where every call takes time
type Methods = Record<string, (...args: any[]) => Promise<unknown>>;
type Internal = Record<string, unknown>;

// Fields, secrets and choices. What a service or collection becomes differs between a service and a widget
export type PlainValueOf<S> = S extends SecretSetting ? string : S extends Field<infer T> ? T : never;

export type UndefinedIfOptional<S> = S extends { optional?: true } ? undefined : never;

type ValueOf<S> =
  S extends ServiceSettingOf<infer T>
    ? T extends Service<any, any, infer M, infer I>
      ? M & I
      : never
    : PlainValueOf<S>;

// externalId is null when this service does not know the record
export type ServiceRecord<S extends Shape> = RecordOf<S> & { externalId: string | null };

export interface ServiceCollection<S extends Shape> {
  readonly id: string;
  get(id: number): Promise<ServiceRecord<S> | undefined>;
  // Newest first, at most 200. after is the id of the last record of the batch before
  query(options?: { after?: number | undefined }): Promise<ServiceRecord<S>[]>;
  save(records: (Partial<RecordOf<S>> & { externalId?: string })[]): Promise<ServiceRecord<S>[]>;
  delete(ids: number[]): Promise<void>;
  on(event: 'change', handler: (records: (ServiceRecord<S> & { deleted: boolean })[]) => unknown): void;
}

// Whether a setting is in data: a collection, or a list with one in it, whose plain values are beside it
export type IsData<S> = S extends CollectionSetting ? true : S extends ListSetting<infer I> ? HasCollection<I> : false;

type EntryOf<S> = S extends CollectionSetting<infer C> ? ServiceCollection<C> : ValueOf<S>;
type RowOf<I> = I extends { kind: string }
  ? EntryOf<I>
  : { readonly [K in keyof I]: EntryOf<I[K]> | UndefinedIfOptional<I[K]> };

export type SettingsOf<S extends Settings> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? never : K]:
    | (S[K] extends ListSetting<infer I> ? readonly RowOf<I>[] : ValueOf<S[K]>)
    | UndefinedIfOptional<S[K]>;
};

export type DataOf<S extends Settings> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? K : never]:
    | (S[K] extends ListSetting<infer I> ? readonly RowOf<I>[] : EntryOf<S[K]>)
    | UndefinedIfOptional<S[K]>;
};

export interface ProblemOptions {
  setting?: string;
  details?: string;
}

export class SettingError extends Error {
  override name = 'SettingError';
  readonly options: ProblemOptions;

  constructor(message: string, options: ProblemOptions = {}) {
    super(message);
    this.options = options;
  }
}

export type Interval = Pick<Temporal.DurationLikeObject, 'days' | 'hours' | 'minutes' | 'seconds'>;

// What start() gets
export interface ServiceContext<S extends Settings = Settings> {
  settings: SettingsOf<S>;
  data: DataOf<S>;
  // Runs right away, then again each time the interval has passed since the last run ended
  every: (interval: Interval, run: () => unknown) => void;
  // For a problem that does not stop the service from working. Null clears it
  warn: (message: string | null, options?: ProblemOptions) => void;
  // Closes something, such as a connection. Also called when start() fails after this
  onStop: (close: () => unknown) => void;
}

// What start() returns
export interface ServiceParts<M = Methods, I = Internal> {
  // For widgets, pages and other services of the plugin
  methods?: M;
  // Only for other services of the plugin
  internal?: I;
}

// The part that goes into manifest.json
export interface ServiceDefinition<S extends Settings = Settings, Id extends string = string> {
  id: Id;
  label: string;
  settings: S;
}

type Started<M, I> = ServiceParts<M, I> | void;

export interface Service<
  S extends Settings = Settings,
  Id extends string = string,
  M = Methods,
  I = Internal,
> extends ServiceDefinition<S, Id> {
  start(context: ServiceContext<S>): Started<M, I> | Promise<Started<M, I>>;
}

export type AnyService = Service<any, any, any, any>;

// The defaults are for a service that returns no methods or internal: without them, any name would be allowed
export const defineService = <
  S extends Settings,
  const Id extends string,
  M extends Methods & { data?: never; running?: never } = {},
  I extends Internal = {},
>(
  service: Service<S, Id, M, I>,
) => service;

export interface Plugin {
  label: string;
  description: string;
  services: AnyService[];
}

export const definePlugin = (plugin: Plugin) => plugin;
