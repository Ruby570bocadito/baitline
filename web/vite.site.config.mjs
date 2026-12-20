// The published site (version A · Buoy).
//   npm run web:build   →  web/dist
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('./site'),
  base: './',
  publicDir: here('./public'),
  plugins: [react()],
  server: { port: 5191, fs: { allow: [here('..')] } },
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    assetsDir: 'static',
    assetsInlineLimit: 0, // no data: URLs, so the CSP can stay strict
  },
});
