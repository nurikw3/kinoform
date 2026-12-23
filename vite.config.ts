import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so the built site works from any sub-path (GitHub Pages).
  base: './',
  server: { port: 5183, strictPort: true },
  build: { chunkSizeWarningLimit: 3000 },
  test: { coverage: { include: ['src/lint/**', 'src/scenes/**'] } },
});
