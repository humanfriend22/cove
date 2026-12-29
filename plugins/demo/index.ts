import { collection, secret, service } from '@cove/sdk/builders';
import { definePlugin, defineService } from '@cove/sdk/server';
import { item } from './collections.ts';

export const account = defineService({
  id: 'account',
  label: 'Account',
  settings: { token: secret({ label: 'Token' }) },

  start({ settings }) {
    return {
      internal: {
        greet: (count: number) => `Record ${count}, fetched with token ${settings.token}`,
      },
    };
  },
});

export const ticker = defineService({
  id: 'ticker',
  label: 'Ticker',
  settings: { account: service<typeof account>('account'), items: collection(item) },

  start({ settings, data, every }) {
    let count = 0;

    async function add() {
      count++;
      await data.items.save([{ externalId: String(count), title: settings.account.greet(count) }]);
      return count;
    }
    every({ seconds: 2 }, add);

    return { methods: { add } };
  },
});

export default definePlugin({
  label: 'Demo',
  description: 'Adds a record every 2 seconds',
  services: [account, ticker],
});
