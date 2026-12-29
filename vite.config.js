import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the built site works from GitHub Pages
  // (https://sangfa727-sketch.github.io/S-e/) and any subpath.
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
