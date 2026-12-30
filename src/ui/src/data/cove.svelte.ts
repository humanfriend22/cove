import type {
  ClientToCore,
  CollectionInfo,
  CoreToClient,
  Dashboard,
  DocumentInfo,
  PageInfo,
  PluginInfo,
  ServiceInfo,
  StorePlugin,
  ThemeInfo,
  Topic,
} from '#protocol/browser.ts';
import { Channel, type Connection, type InputOf } from '#protocol/channel.ts';
import { reloadPluginStyles, reloadStyles } from './styles.svelte.ts';

const RETRY_MS = 1_000;
const PING_INTERVAL_MS = 10_000;
const PING_TIMEOUT_MS = 5_000;

// What Cove last sent. Kept while reconnecting, so the page does not go empty
export const cove = $state({
  connected: false,
  // Whether the list of pages has arrived
  loaded: false,
  pages: [] as PageInfo[],
  services: [] as ServiceInfo[],
  // Undefined until something followed them
  documents: undefined as DocumentInfo[] | undefined,
  folders: [] as string[],
  collections: undefined as CollectionInfo[] | undefined,
  theme: undefined as ThemeInfo | undefined,
  plugins: undefined as
    | { installed: PluginInfo[]; available: StorePlugin[]; problem: string | null }
    | undefined,
  // Each page that was opened, by its id
  dashboards: {} as Record<string, Dashboard>,
});

type CoveHandlers = Pick<
  CoreToClient,
  | 'pages.data'
  | 'services.data'
  | 'documents.data'
  | 'collections.data'
  | 'page.data'
  | 'plugins.data'
  | 'theme.data'
>;
type CollectionHandlers = Pick<CoreToClient, 'collection.data' | 'collection.changed'>;

const coveHandlers: CoveHandlers = {
  'pages.data'({ pages }) {
    cove.pages = pages;
    cove.loaded = true;
  },
  'services.data'({ services }) {
    cove.services = services;
  },
  'documents.data'({ folders, documents }) {
    cove.folders = folders;
    cove.documents = documents;
  },
  'collections.data'({ collections }) {
    cove.collections = collections;
  },
  'theme.data'(theme) {
    // The first one is what the page was loaded with
    const isNew = cove.theme && (cove.theme.name !== theme.name || cove.theme.css !== theme.css);
    cove.theme = theme;
    if (isNew) reloadStyles();
  },
  'plugins.data'(plugins) {
    const versionsOf = (list = cove.plugins) =>
      list?.installed.map(({ id, version }) => `${id} ${version}`).join();
    const isNew = cove.plugins && versionsOf() !== versionsOf(plugins);
    cove.plugins = plugins;
    if (isNew) reloadPluginStyles();
  },
  'page.data'({ id, ...dashboard }) {
    cove.dashboards[id] = dashboard;
  },
};

// Subscribed to again after every reconnect. Every screen needs these:
// the sidebar shows the pages, and an icon when a service has a problem, and all have the theme.
// Plugins come first, since a card needs to know whether its plugin is there
const followed = new Map<string, { topic: Topic; followers: number }>();
for (const topic of ['plugins', 'pages', 'services', 'theme'] as const) {
  followed.set(JSON.stringify({ topic }), { topic: { topic }, followers: 1 });
}

let core: Channel<CoveHandlers & CollectionHandlers, ClientToCore> | undefined;

// Fails at once while Cove cannot be reached
export async function request<K extends keyof ClientToCore>(
  method: K,
  input: InputOf<ClientToCore, K>,
) {
  if (!core) throw new Error('Cove is not connected yet');
  return core.request(method, input);
}

// Several parts of a page can follow the same topic. Returns a function that stops it
export function follow(topic: Topic) {
  const key = JSON.stringify(topic);
  const entry = followed.get(key) ?? { topic, followers: 0 };
  followed.set(key, entry);
  entry.followers++;
  if (entry.followers === 1 && cove.connected) {
    request('subscribe', topic).catch(console.error);
  }
  return () => {
    entry.followers--;
    if (entry.followers) return;
    followed.delete(key);
    if (cove.connected) request('unsubscribe', topic).catch(console.error);
  };
}

export function connect(collectionHandlers: CollectionHandlers) {
  const socket = new WebSocket('/api/socket');
  const connection: Connection = {
    get connected() {
      return socket.readyState === WebSocket.OPEN;
    },
    send(message, done) {
      socket.send(JSON.stringify(message));
      done(null);
    },
    on(event, listener) {
      if (event === 'disconnect') socket.addEventListener('close', listener as () => void);
      else socket.addEventListener('message', ({ data }) => listener(JSON.parse(data as string)));
    },
  };
  const channel = new Channel<CoveHandlers & CollectionHandlers, ClientToCore>(connection, {
    ...coveHandlers,
    ...collectionHandlers,
  });
  core = channel;
  let pings: number | undefined;

  function reconnect() {
    // A dead connection is reported here first, and by close much later
    socket.removeEventListener('close', reconnect);
    socket.close();
    clearInterval(pings);
    cove.connected = false;
    setTimeout(connect, RETRY_MS, collectionHandlers);
  }

  async function ping() {
    const limit = setTimeout(reconnect, PING_TIMEOUT_MS);
    await channel.request('ping', null).catch(() => {});
    clearTimeout(limit);
  }

  socket.addEventListener('close', reconnect);
  socket.addEventListener('open', () => {
    cove.connected = true;
    pings = window.setInterval(ping, PING_INTERVAL_MS);
    for (const { topic } of followed.values())
      channel.request('subscribe', topic).catch(console.error);
  });
}
