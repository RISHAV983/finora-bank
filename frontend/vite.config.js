import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    server: {
      // Same-origin API access in development, matching the production rewrite in vercel.json.
      proxy: { '/api': { target: env.VITE_DEV_API_TARGET || 'http://127.0.0.1:5000' } },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
      exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
      restoreMocks: true,
      clearMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**'],
        exclude: ['src/**/*.test.*', 'src/test/**', 'src/main.jsx', 'src/styles/**'],
        // Unit tests only; the page-level flows are covered by Playwright. Set just below the
        // measured values (59 / 50 / 52 / 59) so a drop fails CI without flaking on small changes.
        thresholds: { statements: 55, branches: 45, functions: 48, lines: 55 },
      },
    },
  };
});
