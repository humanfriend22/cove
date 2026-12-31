import type {
  AppState,
  ClientToCore,
  CollectionInfo,
  CoreToClient,
  Dashboard,
  DocumentInfo,
  PageInfo,
  ServiceInfo,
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
  // Whether the pages, plugins and theme have arrived
  loaded: false,
  pages: [] as PageInfo[],
  services: [] as ServiceInfo[],
  // Undefined until something followed them
  documents: undefined as DocumentInfo[] | undefined,
  folders: [] as string[],
  collections: undefined as CollectionInfo[] | undefined,
  theme: undefined as ThemeInfo | undefined,
  plugins: undefined as AppState['plugins'] | undefined,
  // Each page that was opened, by its id
  dashboards: {} as Record<string, Dashboard>,
});

type CoveHandlers = Pick<
  CoreToClient,
  | 'app.data'
  | 'services.data'
  | 'documents.data'
  | 'documents.changed'
  | 'collections.data'
  | 'page.data'
>;
type CollectionHandlers = Pick<CoreToClient, 'collection.data' | 'collection.changed'>;

function showPlugins(plugins: AppState['plugins']) {
  // One that was only built again for another Cove has the same version
  const buildsOf = (list = cove.plugins) =>
    list?.installed.map(({ id, version, cove: series }) => `${id} ${version} ${series}`).join();
  const isNew = cove.plugins && buildsOf() !== buildsOf(plugins);
  cove.plugins = plugins;
  if (isNew) reloadPluginStyles();
}

function showTheme(theme: ThemeInfo) {
  // The first one is what the page was loaded with
  const isNew = cove.theme && (cove.theme.name !== theme.name || cove.theme.css !== theme.css);
  cove.theme = theme;
  if (isNew) reloadStyles();
}

const coveHandlers: CoveHandlers = {
  'app.data'({ pages, plugins, theme }) {
    if (pages) cove.pages = pages;
    if (plugins) showPlugins(plugins);
    if (theme) showTheme(theme);
    cove.loaded = true;
  },
  'services.data'({ services }) {
    cove.services = services;
  },
  'documents.data'({ folders, documents }) {
    cove.folders = folders;
    cove.documents = documents;
  },
  'documents.changed'({ document }) {
    const others = (cove.documents ?? []).filter(({ id }) => id !== document.id);
    // Newest first, as core sends them
    cove.documents = [document, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
  },
  'collections.data'({ collections }) {
    cove.collections = collections;
  },
  'page.data'({ id, ...dashboard }) {
    cove.dashboards[id] = dashboard;
  },
};

// Subscribed to again after every reconnect, and before what a page needs:
// a card would otherwise say that its plugin is missing or its service was deleted
const followed = new Map<string, { topic: Topic; followers: number }>();
for (const topic of ['app', 'services'] as const) {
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
