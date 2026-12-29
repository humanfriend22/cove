// Test plugin: exposes the secret requests as server functions so a test can drive them.
import cove from '../../src/sdk/sdk.ts';

cove.definePlugin({
  functions: {
    set: ({ name, value }) => cove.secrets.set(name, value),
    get: ({ name }) => cove.secrets.get(name),
    remove: ({ name }) => cove.secrets.remove(name),
  },
});
