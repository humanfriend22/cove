import * as v from 'valibot';
import { CoveError } from '../sdk/errors.ts';
import { NAME_PATTERN } from '../sdk/types.ts';
import { random } from './db.ts';

export class Rule {
  readonly name: string;
  readonly pattern: RegExp;
  readonly prefix: string;
  readonly suffix: string;

  constructor(name: string, pattern: RegExp, prefix = '', suffix = '') {
    this.name = name;
    this.pattern = pattern;
    this.prefix = prefix;
    this.suffix = suffix;
  }

  build(body = random(16)) {
    const value = this.prefix + body + this.suffix;
    this.assert(value);
    return value;
  }

  test(value: string) {
    return this.pattern.test(value);
  }

  /** @throws CoveError `rule_assertion_failed` */
  assert(value: string) {
    if (!this.test(value)) throw new CoveError('rule_assertion_failed', `invalid ${this.name} "${value}"`);
  }
}

/** Field names and collection keys */
export const NAME = new Rule('NAME', NAME_PATTERN);
export const PLUGIN_ID = new Rule('PLUGIN_ID', /^[a-z][a-z0-9_-]*$/);
export const COLLECTION_ID = new Rule('COLLECTION_ID', /^c_[0-9a-f]{16}$/, 'c_');
export const INSTANCE_ID = new Rule('INSTANCE_ID', /^i_[0-9a-f]{16}$/, 'i_');
export const HIDDEN_COLUMN = new Rule('HIDDEN_COLUMN', /^cove_i_[0-9a-f]{16}_id$/, 'cove_', '_id');
export const ARCHIVE_COLUMN = new Rule('ARCHIVE_COLUMN', /^cove_archive_[0-9a-f]{16}$/, 'cove_archive_');

/** @throws CoveError `invalid_shape`, naming the path that failed */
export function parse<S extends v.GenericSchema>(schema: S, value: unknown, label: string): v.InferOutput<S> {
  const result = v.safeParse(schema, value);
  if (result.success) return result.output;
  const issue = result.issues[0];
  throw new CoveError('invalid_shape', `${v.getDotPath(issue) ?? label}: ${issue.message}`);
}
