import cove from '../../package.json' with { type: 'json' };

// Svelte, Bits UI and the SDK only change when this does, so a plugin works with every Cove that has
// the same one, such as 0.3
export const COVE_SERIES = cove.version.split('.').slice(0, 2).join('.');
