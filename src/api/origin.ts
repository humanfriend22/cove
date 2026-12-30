import type { MiddlewareHandler } from 'hono';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

// Any website open in the same browser can try to connect, but it cannot fake its Origin.
// It can point its own domain at this computer, and then both headers match, so the name is checked too
export const onlyFromCove: MiddlewareHandler = async (c, next) => {
  const origin = URL.parse(c.req.header('Origin') ?? '');
  const isAllowed =
    origin?.host === c.req.header('Host') && LOCAL_HOSTS.includes(origin?.hostname ?? '');
  if (!isAllowed) return c.text('Forbidden', 403);
  await next();
};
