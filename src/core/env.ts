import { join } from 'node:path';

export const {
  COVE_ROOT = join(import.meta.dirname, '../..'),
  COVE_BUILD_DIR = join(COVE_ROOT, 'build'),
  COVE_DATA_DIR = join(COVE_ROOT, 'data'),
  COVE_PLUGINS_DIR = join(COVE_DATA_DIR, 'plugins'),
  // An address or a file
  COVE_PLUGINS_INDEX = process.env.NODE_ENV === 'production'
    ? 'https://raw.githubusercontent.com/humanfriend22/cove/main/plugins/index.json'
    : join(COVE_ROOT, 'plugins/index.json'),
} = process.env;
