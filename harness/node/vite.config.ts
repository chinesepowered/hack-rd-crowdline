// `pnpm harness`: serves the shell at /harness/web/ and the app's entry
// points at /src/client/*.html, with only the platform modules swapped.

import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { harnessPlugin } from './plugin.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const root = here('../../');

export default defineConfig({
  root,
  appType: 'mpa',
  plugins: [react(), tailwind(), harnessPlugin()],
  resolve: {
    alias: {
      '@devvit/web/client': here('../web/fake-client.ts'),
      '@devvit/web/server': here('./fake-server.ts'),
      '@devvit/analytics/server/reddit': here('./fake-analytics.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.HARNESS_PORT ?? 7474),
    strictPort: true,
    open: false,
  },
  clearScreen: false,
});
