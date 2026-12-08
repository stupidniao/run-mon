import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

/**
 * Isolated entry for the debug-only native storage contract runner. Its output
 * (`dist-contract`) is never copied into the normal APK or served by the app
 * entry; `scripts/check-storage-harness.mjs` enforces that separation.
 */
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist-contract',
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL('./contract.html', import.meta.url)),
    },
  },
  server: {
    port: 5175,
    strictPort: true,
    open: '/contract.html',
  },
});
