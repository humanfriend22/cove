import { join } from 'node:path';

export const {
  COVE_ROOT = join(import.meta.dirname, '../..'),
  COVE_BUILD_DIR = join(COVE_ROOT, 'build'),
  COVE_DATA_DIR = join(COVE_ROOT, 'data'),
  COVE_PLUGINS_DIR = join(COVE_BUILD_DIR, 'plugins'),
  COVE_PLUGINS_REPO = process.env.NODE_ENV === 'production' ? 'github.com/humanfriend22/cove' : '.',
} = process.env;
