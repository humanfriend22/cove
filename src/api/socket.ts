import { EventEmitter } from 'node:events';
import { upgradeWebSocket } from '@hono/node-server';
import { Hono } from 'hono';
import { connectClient } from './client.ts';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

export const socket = new Hono();

// Any website open in the same browser can try to connect, but it cannot fake its Origin.
// It can point its own domain at this computer, and then both headers match, so the name is checked too
socket.use(async (c, next) => {
  const origin = URL.parse(c.req.header('Origin') ?? '');
  const isAllowed =
    origin?.host === c.req.header('Host') && LOCAL_HOSTS.includes(origin?.hostname ?? '');
  if (!isAllowed) return c.text('Forbidden', 403);
  await next();
});

socket.get(
  '/',
  upgradeWebSocket(() => {
    const events = new EventEmitter();
    return {
      onOpen(_event, context) {
        connectClient({
          get connected() {
            return context.readyState === WebSocket.OPEN;
          },
          send(message: object, done: (error: null) => void) {
            context.send(JSON.stringify(message));
            done(null);
          },
          on: events.on.bind(events),
        });
      },
      onMessage(event, context) {
        try {
          events.emit('message', JSON.parse(event.data as string));
        } catch (error) {
          console.error(error);
          context.close();
        }
      },
      onClose: () => void events.emit('disconnect'),
    };
  }),
);
