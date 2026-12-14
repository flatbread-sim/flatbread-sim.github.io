import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Served from the root of flatbread-sim.github.io, so the base path is '/'.
export default defineConfig({
  plugins: [react()],
  base: '/',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
