import type { PageDefinition, WidgetDefinition } from '#sdk/client/define.ts';
import type { ServiceDefinition } from '#sdk/server/service.ts';

// A built plugin's manifest.json
export interface Manifest {
  id: string;
  version: string;
  // The Cove it was built for, such as 0.3
  cove: string;
  label: string;
  description: string;
  services: ServiceDefinition[];
  widgets: (WidgetDefinition & { id: string })[];
  pages: (PageDefinition & { id: string })[];
}
