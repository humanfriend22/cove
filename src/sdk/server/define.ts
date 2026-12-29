import type { AnyService } from './service.ts';

export interface Plugin {
  label: string;
  description: string;
  services: AnyService[];
}

export const definePlugin = (plugin: Plugin) => plugin;
