import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/**
 * Which build of the game this is. Players only meet players on the same build: it is part of the public
 * session names, so after an update everyone who loads the page plays the new version together, while
 * games on the old version play on until their players leave.
 */
function buildId(command: string) {
  if (command === 'serve') return 'dev';
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().slice(0, 12) || 'dev';
  } catch {
    return 'dev';
  }
}

export default defineConfig(({ command }) => ({
  // Relative base so the build works from any folder or GitHub Pages path.
  base: './',
  build: { chunkSizeWarningLimit: 1000 },
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId(command)) },
}));
