// Goes through settings, and the rows of those that are lists.
// A list is saved as an array. A row of a single setting is that setting's value, and a row of a
// group is an object with a value per name.
// A path says where a setting is: classes, sources.0.courses, or show.2 for a single one.
// Never save a path, since removing a row moves the ones after it
import type {
  ListGroup,
  ListItem,
  ListSetting,
  PictureSetting,
  SavedCollection,
  Setting,
} from '#sdk/builders/index.ts';

type Definitions = Record<string, Setting | PictureSetting>;

// One setting that is not a list. Value is undefined when it is not filled in
export interface Leaf {
  path: string;
  setting: Exclude<Setting | PictureSetting, ListSetting>;
  value: unknown;
}

// A group can have a setting that is called kind, but that is never text
export const isGroup = (item: ListItem | ListGroup): item is ListGroup => typeof item.kind !== 'string';

// The author's label, or else the last name in the path, since a row only has a number
export const labelOf = ({ path, setting }: Leaf) =>
  setting.label ?? path.split('.').findLast(part => !/^\d+$/.test(part))!;

// What is filled in, or else the author's default
export const valueOf = ({ setting, value }: Leaf) => value ?? ('default' in setting ? setting.default : undefined);

// Replaces each leaf with what resolve returns, and keeps the lists and rows around them.
// Undefined for a list that is not filled in
export function mapSetting(
  path: string,
  setting: Setting | PictureSetting,
  value: unknown,
  resolve: (leaf: Leaf) => unknown,
): unknown {
  if (setting.kind !== 'list') return resolve({ path, setting, value: value ?? undefined });
  if (!Array.isArray(value)) return;
  const { item } = setting;
  return value.map((row: unknown, index) => {
    const rowPath = `${path}.${index}`;
    if (!isGroup(item)) return mapSetting(rowPath, item, row, resolve);
    const values = (row ?? {}) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(item).map(([name, setting]) => [
        name,
        mapSetting(`${rowPath}.${name}`, setting, values[name], resolve),
      ]),
    );
  });
}

// Every leaf of every setting, those inside lists included
export function listLeaves(definitions: Definitions, values: Record<string, unknown>) {
  const leaves: Leaf[] = [];
  for (const [name, setting] of Object.entries(definitions)) {
    mapSetting(name, setting, values[name], leaf => leaves.push(leaf));
  }
  return leaves;
}

// The ids of the services chosen in these settings
export const findChosenServices = (definitions: Definitions = {}, values: Record<string, unknown>) =>
  listLeaves(definitions, values)
    .filter(({ setting, value }) => setting.kind === 'service' && value)
    .map(({ value }) => value as string);

export const isSavedCollection = (value: unknown): value is SavedCollection =>
  typeof value === 'object' && value !== null && 'id' in value && 'fieldMap' in value;

// Every saved collection inside a value, at any depth. Needs no definition
export function findSavedCollections(value: unknown): SavedCollection[] {
  if (isSavedCollection(value)) return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(findSavedCollections);
}

// The same question as the type HasCollection, for a setting
export function hasCollection(setting: Setting | PictureSetting) {
  if (setting.kind !== 'list') return setting.kind === 'collection';
  const items = isGroup(setting.item) ? Object.values(setting.item) : [setting.item];
  return items.some(({ kind }) => kind === 'collection');
}
