import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' makes the build relocatable, so it works on GitHub Pages
// regardless of the repository name.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{js,jsx}'],
    coverage: {
      include: ['src/**'],
      exclude: [
        'src/**/*.test.{js,jsx}',
        // Bootstrap and WebGL-bound wiring: exercised by the Playwright
        // e2e suite instead of unit tests.
        'src/main.jsx',
        'src/App.jsx',
        'src/features/game/engine.js',
      ],
      thresholds: {
        statements: 97,
        branches: 92,
        functions: 97,
        lines: 97,
      },
    },
  },
});
