// Test plugin: exposes log and notify as server functions so a test can drive them.
import cove from '../../src/sdk/sdk.ts';

cove.definePlugin({
  functions: {
    log: ({ message, level }) => cove.log(message, level),
    notify: alert => cove.notify(alert),
  },
});
