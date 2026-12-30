import type { DocumentSetting, SavedCollection, Setting, Shape } from '@cove/sdk/builders';
import type { CollectionInfo, WidgetInfo, WidgetTypes } from '#protocol/browser.ts';

export type SettingDefinitions = Record<string, Setting | DocumentSetting>;
export type SettingValues = Record<string, unknown>;

function startValueOf(setting: Setting | DocumentSetting) {
  if ('default' in setting && setting.default !== undefined) return setting.default;
  if (setting.kind === 'boolean') return false;
  if (setting.kind === 'select' && setting.choices?.length === 1) return setting.choices[0];
}

// What a form starts with. Secrets are left out, since they never reach the browser
export const fillIn = (definitions: SettingDefinitions, saved: SettingValues): SettingValues =>
  Object.fromEntries(
    Object.entries(definitions)
      .filter(([, { kind }]) => kind !== 'secret')
      .map(([name, setting]) => [name, saved[name] ?? startValueOf(setting)]),
  );

// An empty setting is not saved
export const dropEmpty = (values: SettingValues): SettingValues =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => ![undefined, null, ''].includes(value as null)),
  );

// crypto.randomUUID only works over https
export const createId = () => `w_${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16)}`;

export const createWidget = (
  plugin: string | null,
  { id: type, settings }: WidgetTypes['widgets'][number],
): WidgetInfo => ({
  id: createId(),
  plugin,
  type,
  label: null,
  settings: dropEmpty(fillIn(settings, {})),
});

// Fields with the same name and kind are matched already
export function matchFields(shape: Shape, { id, fields }: CollectionInfo): SavedCollection {
  const matches = Object.entries(shape).flatMap(([name, { kind, label = name }]) => {
    const names = [name.toLowerCase(), label.toLowerCase()];
    const match = fields.find(
      field => field.kind === kind && names.includes(field.label.toLowerCase()),
    );
    return match ? [[name, match.id]] : [];
  });
  return { id, fieldMap: Object.fromEntries(matches) as SavedCollection['fieldMap'] };
}

// For an input with type="datetime-local", which has no timezone
export function toLocalTime(moment: unknown) {
  if (typeof moment !== 'string') return '';
  const date = new Date(moment);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const fromLocalTime = (text: string) => (text ? new Date(text).toISOString() : undefined);
