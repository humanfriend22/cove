import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  out: './data/migrations',
  schema: './src/core/schema.ts',
  dialect: 'sqlite',
  dbCredentials: {
    url: './data/cove.db',
  },
});
