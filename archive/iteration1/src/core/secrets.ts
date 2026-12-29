import type { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function encrypt(key: Buffer, text: string, context: string): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(context));
  const cipherText = Buffer.concat([cipher.update(text, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, cipherText]);
}

function decrypt(key: Buffer, data: Uint8Array, context: string): string {
  const buffer = Buffer.from(data);
  const iv = buffer.subarray(0, IV_LENGTH);
  const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const cipherText = buffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cipherText), decipher.final()]).toString('utf-8');
}

export function loadMasterKey(): Buffer {
  const encoded = process.env.COVE_MASTER_KEY;
  if (!encoded) throw new Error('COVE_MASTER_KEY not found');
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) throw new Error(`COVE_MASTER_KEY must be 32 bytes, base64 encoded. (got ${key.byteLength})`);
  return key;
}

export function createSecretsTable(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS secrets (
      plugin_id TEXT NOT NULL,
      name TEXT NOT NULL,
      value BLOB NOT NULL,
      PRIMARY KEY (plugin_id, name)
    ) STRICT`);
}

export function setSecret(db: DatabaseSync, key: Buffer, pluginId: string, name: string, value: string): void {
  const encrypted = encrypt(key, value, JSON.stringify([pluginId, name]));
  db.prepare(
    `INSERT INTO secrets (plugin_id, name, value) VALUES (?, ?, ?)
     ON CONFLICT (plugin_id, name) DO UPDATE SET value = excluded.value`,
  ).run(pluginId, name, encrypted);
}

export function getSecret(db: DatabaseSync, key: Buffer, pluginId: string, name: string): string | undefined {
  const row = db.prepare('SELECT value FROM secrets WHERE plugin_id = ? AND name = ?').get(pluginId, name) as
    | { value: Uint8Array }
    | undefined;
  if (!row) return undefined;
  return decrypt(key, row.value, JSON.stringify([pluginId, name]));
}

export function deleteSecret(db: DatabaseSync, pluginId: string, name: string): void {
  db.prepare('DELETE FROM secrets WHERE plugin_id = ? AND name = ?').run(pluginId, name);
}
