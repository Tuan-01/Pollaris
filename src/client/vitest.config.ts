import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/tests/setup.ts'],
    include: ['src/tests/unit/**/*.test.{ts,tsx}'],
    clearMocks: true,
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage/unit-client',
      reporter: ['text', 'lcov', 'json-summary', 'html'],
      include: [
        'src/lib/**/*.{ts,tsx}',
        'src/context/**/*.{ts,tsx}',
        'src/components/**/*.{ts,tsx}',
      ],
      exclude: ['src/tests/**', '**/*.d.ts', '**/types/**'],
      thresholds: {
        statements: 80,
      },
    },
  },
});
