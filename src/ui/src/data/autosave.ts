// Saves a document while it is typed into: one save at a time, always with the newest content
import { STALE_DOCUMENT } from '#protocol/browser.ts';

export type SaveState = 'saved' | 'waiting' | 'failed' | 'stale';

type Content = Record<string, unknown>;

interface Options {
  version: number;
  // Answers with the new version
  save: (version: number, content: Content) => Promise<number>;
  onState: (state: SaveState, error?: string) => void;
  delay?: number;
}

export class Autosaver {
  #options: Options;
  #version: number;
  // Changed and not on its way yet
  #next: Content | undefined;
  #sending: Promise<void> | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isStale = false;

  constructor(options: Options) {
    this.#options = options;
    this.#version = options.version;
  }

  change(content: Content) {
    if (this.#isStale) return;
    this.#next = content;
    this.#options.onState('waiting');
    this.#wait();
  }

  // Saves now, also what failed before. Ends when everything is saved or a save fails
  async flush() {
    clearTimeout(this.#timer);
    while (this.#sending) await this.#sending;
    while (this.#next && !this.#isStale) {
      if (!(await this.#send())) return;
    }
  }

  #wait() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#send(), this.#options.delay ?? 800);
  }

  // False when it failed
  async #send() {
    // The save that is on its way starts the next one when it ends
    if (this.#sending || this.#isStale || !this.#next) return true;
    const content = this.#next;
    this.#next = undefined;
    let ok = true;
    this.#sending = this.#options
      .save(this.#version, content)
      .then(version => {
        this.#version = version;
        if (!this.#next) this.#options.onState('saved');
      })
      .catch((error: Error) => {
        ok = false;
        this.#isStale = error.message === STALE_DOCUMENT;
        this.#next ??= content;
        this.#options.onState(this.#isStale ? 'stale' : 'failed', error.message);
      })
      .finally(() => (this.#sending = undefined));
    await this.#sending;
    if (ok && this.#next) this.#wait();
    return ok;
  }
}
