import type { WidgetDefinition } from '#sdk/client/define.ts';
import type { ServiceDefinition } from '#sdk/server/service.ts';

// A built plugin's manifest.json
export interface Manifest {
  id: string;
  version: string;
  label: string;
  description: string;
  services: ServiceDefinition[];
  widgets: (WidgetDefinition & { id: string })[];
}
