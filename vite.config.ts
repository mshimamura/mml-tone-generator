import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from a GitHub Pages project subpath
// (https://mshimamura.github.io/mml-tone-generator/) and from file://-like hosts.
export default defineConfig({
  base: './',
  plugins: [react()],
});
