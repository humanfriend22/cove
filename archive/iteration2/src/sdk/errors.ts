export const COVE_ERROR_CODES = [
  'not_opened',
  'invalid_shape',
  'rule_assertion_failed',
  'invalid_value',
  'unknown_field',
  'cap_exceeded',
  'collection_unmapped',
  'not_connected',
  'timeout',
  'internal',
] as const;
export type CoveErrorCode = (typeof COVE_ERROR_CODES)[number];

export class CoveError extends Error {
  readonly code: CoveErrorCode;

  constructor(code: CoveErrorCode, message?: string) {
    super(message);
    this.name = 'CoveError';
    this.code = code;
  }
}
