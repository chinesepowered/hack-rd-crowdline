import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fake = (path: string) =>
  fileURLToPath(new URL(`./harness/node/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@devvit/web/server': fake('fake-server.ts'),
      '@devvit/analytics/server/reddit': fake('fake-analytics.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
