// By the plugin's own field names, such as title. Core translates them to field ids
export type RecordData = Record<string, unknown>;

// In every message, service is the id of a service the user created,
// and collection is the path of one of its settings, such as assignments or sources.0.courses (settings.ts)

export interface PluginMethods {
  'service.start'(input: {
    service: string;
    type: string;
    settings: Record<string, unknown>;
    // Paths of the collection settings that are filled in
    collections: string[];
  }): void;
  'service.stop'(input: { service: string }): void;
  // One of its methods, never something from internal
  'service.call'(input: { service: string; method: string; args: unknown[] }): unknown;
  'data.changed'(input: { service: string; collection: string; records: RecordData[] }): void;
  ping(input: null): void;
}

export interface CoreMethods {
  'data.get'(input: { service: string; collection: string; id: number }): RecordData | undefined;
  'data.query'(input: { service: string; collection: string; after?: number | undefined }): RecordData[];
  'data.save'(input: { service: string; collection: string; records: RecordData[] }): RecordData[];
  'data.delete'(input: { service: string; collection: string; ids: number[] }): void;
  'service.state'(input: { service: string; state: ServiceState }): void;
  log(input: { service: string; level: 'info' | 'warning' | 'error'; text: string }): void;
}

export type ServiceStatus =
  | 'needsSetup'
  | 'crashed'
  | 'failing'
  | 'waiting'
  | 'warning'
  | 'starting'
  | 'working'
  | 'off';

// After the name of a service: "Canvas needs setup"
export const STATUS_TEXT: Record<ServiceStatus, string> = {
  needsSetup: 'needs setup',
  crashed: 'crashed',
  failing: 'is failing',
  waiting: 'is waiting',
  warning: 'has a warning',
  starting: 'is starting',
  working: 'is working',
  off: 'is off',
};

export interface ServiceState {
  status: ServiceStatus;
  message: string | null;
  details: string | null;
  setting: string | null;
}
