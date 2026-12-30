import { EventEmitter } from 'node:events';
import { upgradeWebSocket } from '@hono/node-server';
import { Hono } from 'hono';
import { connectClient } from './client.ts';
import { onlyFromCove } from './origin.ts';

export const socket = new Hono();

socket.use(onlyFromCove);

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
