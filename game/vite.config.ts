import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any folder or GitHub Pages path.
  base: './',
  build: { chunkSizeWarningLimit: 1000 },
});
