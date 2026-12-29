import { setTimeout } from 'node:timers/promises';
import type {
  CollectionSetting,
  Field,
  RecordOf,
  SecretSetting,
  ServiceSettingOf,
  Setting,
  Shape,
} from './builders.ts';

type Settings = Record<string, Setting>;

type ValueOf<S> =
  S extends ServiceSettingOf<infer T>
    ? T
    : S extends SecretSetting
      ? string
      : S extends Field<infer T>
        ? T
        : never;

// Collections are left out: a service reaches them through data
export type SettingsOf<S extends Settings> = {
  readonly [K in keyof S as S[K] extends CollectionSetting ? never : K]:
    | ValueOf<S[K]>
    | (S[K] extends { optional?: true } ? undefined : never);
};

// externalId is null when this service does not know the record
export type ServiceRecord<S extends Shape> = RecordOf<S> & { externalId: string | null };

export interface ServiceCollection<S extends Shape> {
  get(id: string): Promise<ServiceRecord<S> | undefined>;
  query(): Promise<ServiceRecord<S>[]>;
  save(records: (Partial<RecordOf<S>> & { externalId?: string })[]): Promise<ServiceRecord<S>[]>;
  delete(ids: string[]): Promise<void>;
  on(
    event: 'change',
    handler: (records: (ServiceRecord<S> & { deleted: boolean })[]) => unknown,
  ): void;
}

export type DataOf<S extends Settings> = {
  readonly [
    K in keyof S as S[K] extends CollectionSetting ? K : never
  ]: S[K] extends CollectionSetting<infer C> ? ServiceCollection<C> : never;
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

type Interval = Pick<Temporal.DurationLikeObject, 'days' | 'hours' | 'minutes' | 'seconds'>;

const MAX_DURATION_MS = 2 ** 31;
function toMilliseconds(interval: Interval) {
  const ms = Temporal.Duration.from(interval).total('milliseconds');
  // Node runs a timer longer than this right away
  if (ms <= 0 || ms >= MAX_DURATION_MS)
    throw new Error('An interval must be more than 0 and less than 25 days');
  return ms;
}

// What entry.ts gives each service
export interface ServiceContext<S extends Settings> {
  settings: SettingsOf<S>;
  data: DataOf<S>;
  worked(timer: symbol): void;
  failed(timer: symbol, error: unknown): void;
  warn(message: string | null, options: ProblemOptions): void;
  stopped: AbortSignal;
}

export class CoveService<S extends Settings> {
  readonly #context: ServiceContext<S>;

  constructor(context: ServiceContext<S>) {
    this.#context = context;
  }

  protected get settings() {
    return this.#context.settings;
  }

  protected get data() {
    return this.#context.data;
  }

  start(): void | Promise<void> {}

  // Also called when start failed, so it can close what was already open
  stop(): void | Promise<void> {}

  // For a problem that does not stop the service from working. Null clears it
  protected warn(message: string | null, options: ProblemOptions = {}) {
    this.#context.warn(message, options);
  }

  protected every(interval: Interval, run: () => unknown) {
    const delay = toMilliseconds(interval);
    const { stopped } = this.#context;
    const timer = Symbol('timer');

    const loop = async () => {
      while (!stopped.aborted) {
        try {
          await run();
          this.#context.worked(timer);
        } catch (error) {
          this.#context.failed(timer, error);
        }
        // Rejects when the service stops, which ends the wait early
        await setTimeout(delay, undefined, { signal: stopped }).catch(() => {});
      }
    };
    void loop();
  }
}

export interface ServiceDefinition<S extends Settings = Settings> {
  id: string;
  label: string;
  settings: S;
}

export interface ServiceClass<T = CoveService<Settings>> {
  new (context: never): T;
  definition: ServiceDefinition;
}

export function Service<S extends Settings>(definition: ServiceDefinition<S>) {
  return class extends CoveService<S> {
    static readonly definition = definition;
  };
}
