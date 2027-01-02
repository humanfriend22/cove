import type { MiddlewareHandler } from 'hono';

// Any website open in the same browser can try to connect, but it cannot fake its Origin
export const onlyFromCove: MiddlewareHandler = async (c, next) => {
  const origin = URL.parse(c.req.header('Origin') ?? '');
  if (!origin || origin.host !== c.req.header('Host')) return c.text('Forbidden', 403);
  await next();
};
