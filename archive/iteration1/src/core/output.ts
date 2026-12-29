import type { Plugin } from './plugin.ts';

/**
 * @brief Print a plugin's `cove.log` and `cove.notify` calls to the console, tagged with its id
 * @param pluginId Id of the plugin
 * @param plugin The plugin to listen to
 */
export function printPluginOutput(pluginId: string, plugin: Plugin): void {
  // Log levels are named like the console methods
  plugin.on('log', ({ level, message }) => console[level](`[${pluginId}] ${message}`));

  // There is nowhere to deliver alerts yet, so they are printed too
  plugin.on('notify', ({ title, body, level = 'info' }) =>
    console.log(`[${pluginId}] notification (${level}): ${title}${body ? ` - ${body}` : ''}`),
  );
}
