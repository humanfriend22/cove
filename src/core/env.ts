import { join } from 'node:path';
import cove from '../../package.json' with { type: 'json' };

// Only includes major and minor version; e.g. 1.4.x -> 1.4
export const COVE_MINOR_VERSION = cove.version.split('.').slice(0, 2).join('.');
// asserts 3 numbers seperated by .
export const isPluginVersion = (version: string) => /^\d+\.\d+\.\d+$/.test(version);

export const {
  COVE_ROOT = join(import.meta.dirname, '../..'),
  COVE_BUILD_DIR = join(COVE_ROOT, 'build'),
  COVE_DATA_DIR = join(COVE_ROOT, 'data'),
  COVE_PLUGINS_DIR = join(COVE_BUILD_DIR, 'plugins'),
  COVE_PLUGINS_INDEX = process.env.NODE_ENV === 'production'
    ? 'https://humanfriend22.github.io/cove/plugins.json'
    : join(COVE_BUILD_DIR, 'pages/plugins.json'),
} = process.env;
