import { Hono } from 'hono';
import { deleteService, readServiceDetails, readServiceTypes, saveService } from '#core/plugins.ts';
import { readInput } from './request.ts';

export const services = new Hono();

services.get('/types', c => c.json(readServiceTypes()));

services.get('/:id', c => {
  const service = readServiceDetails(c.req.param('id'));
  return service ? c.json(service) : c.notFound();
});

services.post('/', async c => {
  saveService(await readInput(c, 'service.save'));
  return c.body(null, 204);
});

services.post('/:id', async c => {
  const id = c.req.param('id');
  if (!readServiceDetails(id)) return c.notFound();
  saveService(await readInput(c, 'service.save'), id);
  return c.body(null, 204);
});

services.delete('/:id', c => {
  deleteService(c.req.param('id'));
  return c.body(null, 204);
});
