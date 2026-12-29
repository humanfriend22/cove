export type Message =
  | { id: number; method: string; input: unknown }
  | { id: number; output: unknown }
  | { id: number; error: string };

export interface Connection {
  connected: boolean;
  send?(message: Message, done: (error: Error | null) => void): unknown;
  on(event: 'message' | 'disconnect', listener: (message: Message) => void): unknown;
}

type Methods<M> = { [K in keyof M]: (input: any) => unknown };

export type InputOf<M extends Methods<M>, K extends keyof M> = Parameters<M[K]>[0];

const readMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Local is what this side answers, Remote is what it can ask the other side
export class Channel<Local extends Methods<Local>, Remote extends Methods<Remote>> {
  readonly #connection: Connection;
  readonly #handlers: Local;
  // What the other side is told when a handler throws
  readonly #describeError: (error: unknown) => string;
  readonly #waiting = new Map<number, PromiseWithResolvers<unknown>>();
  #lastId = 0;

  constructor(connection: Connection, handlers: Local, describeError = readMessage) {
    this.#connection = connection;
    this.#handlers = handlers;
    this.#describeError = describeError;

    connection.on('message', message => {
      if ('method' in message) return void this.#answer(message.id, message.method, message.input);
      const request = this.#waiting.get(message.id);
      this.#waiting.delete(message.id);
      if ('error' in message) request?.reject(new Error(message.error));
      else request?.resolve(message.output);
    });
    connection.on('disconnect', () => {
      for (const request of this.#waiting.values())
        request.reject(new Error('The connection closed before an answer came'));
      this.#waiting.clear();
    });
  }

  async request<K extends keyof Remote & string>(method: K, input: InputOf<Remote, K>) {
    const id = ++this.#lastId;
    const request = Promise.withResolvers<unknown>();
    this.#waiting.set(id, request);
    this.#send({ id, method, input }).catch(error => {
      this.#waiting.delete(id);
      request.reject(error);
    });
    return request.promise as Promise<ReturnType<Remote[K]>>;
  }

  #send(message: Message) {
    return new Promise<void>((resolve, reject) => {
      if (!this.#connection.connected) throw new Error('The connection is closed');
      this.#connection.send!(message, error => (error ? reject(error) : resolve()));
    });
  }

  async #answer(id: number, method: string, input: unknown) {
    try {
      if (!Object.hasOwn(this.#handlers, method)) throw new Error(`Unknown message ${method}`);
      const output = await this.#handlers[method as keyof Local](input);
      await this.#send({ id, output });
    } catch (error) {
      // Fails only when the other side is gone, and then nobody needs the answer
      await this.#send({ id, error: this.#describeError(error) }).catch(() => {});
    }
  }
}
