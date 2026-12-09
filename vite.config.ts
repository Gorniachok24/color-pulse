import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };

// `base: './'` emits relative asset URLs, so the same build works at the
// domain root (local preview) and under the GitHub Pages repository subpath
// (https://<owner>.github.io/color-pulse/) without any per-environment config.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2020',
    // Phaser is a single ~1.2 MB (minified) dependency; this is expected.
    chunkSizeWarningLimit: 1600,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
