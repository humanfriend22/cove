import type { PictureSetting, SavedCollection, Setting, Shape } from '@cove/sdk/builders';
import type { CollectionInfo, WidgetInfo, WidgetTypes } from '#protocol/browser.ts';

export type SettingDefinitions = Record<string, Setting | PictureSetting>;
export type SettingValues = Record<string, unknown>;

function resolveStartValue(setting: Setting | PictureSetting) {
  if ('default' in setting && setting.default !== undefined) return setting.default;
  if (setting.kind === 'boolean') return false;
  if (setting.kind === 'select' && setting.choices?.length === 1) return setting.choices[0];
}

// What a form starts with. Secrets are left out, since they never reach the browser
export const fillIn = (definitions: SettingDefinitions, saved: SettingValues): SettingValues =>
  Object.fromEntries(
    Object.entries(definitions)
      .filter(([, { kind }]) => kind !== 'secret')
      .map(([name, setting]) => [name, saved[name] ?? resolveStartValue(setting)]),
  );

const isFilled = (value: unknown) => value !== undefined && value !== null && value !== '';

// Only a list is saved as an array
function cleanRows(value: unknown) {
  if (!Array.isArray(value)) return value;
  const rows = value.filter(isFilled).map(row => (typeof row === 'object' ? dropEmpty(row as SettingValues) : row));
  return rows.length ? rows : undefined;
}

// An empty setting is not saved, and neither is a list without rows
export const dropEmpty = (values: SettingValues): SettingValues =>
  Object.fromEntries(
    Object.entries(values)
      .map(([name, value]) => [name, cleanRows(value)] as const)
      .filter(([, value]) => isFilled(value)),
  );

export const createWidget = (
  plugin: string | null,
  { id: type, settings }: WidgetTypes['widgets'][number],
): WidgetInfo => ({
  // crypto.randomUUID only works over https
  id: `w_${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16)}`,
  plugin,
  type,
  label: null,
  settings: dropEmpty(fillIn(settings, {})),
});

// Fields with the same name and kind are matched already. The other names only count when there is none
export function matchFields(shape: Shape, { id, fields }: CollectionInfo): SavedCollection {
  const matched = Object.entries(shape).flatMap(([name, { kind, label = name, matches = [] }]) => {
    const sameKind = fields.filter(field => field.kind === kind);
    const match = [name, label, ...matches]
      .map(wanted => sameKind.find(field => field.label.toLowerCase() === wanted.toLowerCase()))
      .find(found => found !== undefined);
    return match ? [[name, match.id]] : [];
  });
  return { id, fieldMap: Object.fromEntries(matched) as SavedCollection['fieldMap'] };
}
