// Baitline web. The lab builds three versions of the same page (buoy, blue, lime) plus an index to compare them.
//   node web/sync-data.mjs && npx vite build --config web/vite.config.mjs
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const PAGES = ['index', 'buoy', 'blue', 'lime'];

export default defineConfig({
  root: here('./lab'),
  base: './',
  publicDir: here('./public'),
  plugins: [react()],
  server: { port: 5190, fs: { allow: [here('..')] } },
  build: {
    outDir: here('./dist-lab'),
    emptyOutDir: true,
    assetsDir: 'static',
    rollupOptions: { input: Object.fromEntries(PAGES.map((p) => [p, here(`./lab/${p}.html`)])) },
  },
});
