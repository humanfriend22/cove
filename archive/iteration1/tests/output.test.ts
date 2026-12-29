import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { printPluginOutput } from '../src/core/output.ts';
import { Plugin } from '../src/core/plugin.ts';

const entry = fileURLToPath(new URL('./fixtures/output-plugin.js', import.meta.url));

describe('printPluginOutput', () => {
  let plugin: Plugin | undefined;

  afterEach(async () => {
    await plugin?.stop();
    vi.restoreAllMocks();
  });

  async function start() {
    plugin = new Plugin(entry);
    printPluginOutput('demo', plugin);
    await plugin.start({ collections: [], settings: {} });
    return plugin;
  }

  it('prints each log level with the plugin id', async () => {
    const spies = {
      debug: vi.spyOn(console, 'debug').mockImplementation(() => {}),
      info: vi.spyOn(console, 'info').mockImplementation(() => {}),
      warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
      error: vi.spyOn(console, 'error').mockImplementation(() => {}),
    };
    const running = await start();
    for (const level of ['debug', 'info', 'warn', 'error'] as const)
      await running.request('call', { fn: 'log', args: { message: `m-${level}`, level } });

    for (const [level, spy] of Object.entries(spies)) expect(spy).toHaveBeenCalledWith(`[demo] m-${level}`);
  });

  it('logs at info when no level is given', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const running = await start();
    await running.request('call', { fn: 'log', args: { message: 'hello' } });
    expect(info).toHaveBeenCalledWith('[demo] hello');
  });

  it('prints notifications with their level, title and body', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const running = await start();
    await running.request('call', {
      fn: 'notify',
      args: { title: 'New grade', body: 'Math: A', level: 'warning' },
    });
    await running.request('call', { fn: 'notify', args: { title: 'Plain' } });

    expect(log).toHaveBeenCalledWith('[demo] notification (warning): New grade - Math: A');
    expect(log).toHaveBeenCalledWith('[demo] notification (info): Plain');
  });
});
