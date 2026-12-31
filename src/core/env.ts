import { join } from 'node:path';
import cove from '../../package.json' with { type: 'json' };

// Only includes major and minor version; e.g. 1.4.x -> 1.4
export const COVE_MINOR_VERSION = cove.version.split('.').slice(0, 2).join('.');

const isProd = process.env.NODE_ENV === 'production';

export const {
  COVE_ROOT = join(import.meta.dirname, '../..'),
  COVE_BUILD_DIR = join(COVE_ROOT, 'build'),
  COVE_DATA_DIR = join(COVE_ROOT, 'data'),
  COVE_PLUGINS_DIR = join(isProd ? COVE_DATA_DIR : COVE_BUILD_DIR, 'plugins'),
  COVE_PLUGINS_INDEX = isProd
    ? 'https://humanfriend22.github.io/cove/plugins.json'
    : join(COVE_BUILD_DIR, 'pages/plugins.json'),
  COVE_HOST = isProd ? '0.0.0.0' : '127.0.0.1',
} = process.env;

console.log(COVE_ROOT, COVE_BUILD_DIR, COVE_DATA_DIR, COVE_PLUGINS_DIR, COVE_PLUGINS_INDEX, COVE_HOST);
