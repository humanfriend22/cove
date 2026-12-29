import { request } from './transport.ts';

// Internal secrets
export type Secrets = {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
};

/**
 * Builds the secrets store for one Integration instance
 * @param instanceId the instance the secrets belong to
 */
export function buildSecrets(instanceId: string): Secrets {
  return {
    get: name => request('secret.get', { name }, { instanceId }),
    set: async (name, value) => {
      await request('secret.set', { name, value }, { instanceId });
    },
    delete: async name => {
      await request('secret.delete', { name }, { instanceId });
    },
  };
}
