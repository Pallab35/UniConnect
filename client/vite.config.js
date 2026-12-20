import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react';

// Node 22.4+ has its own experimental localStorage that hides the test browser's one: switch it off for tests
const [major, minor] = process.versions.node.split('.').map(Number);
const nodeStorageOff = major > 22 || (major === 22 && minor >= 4) ? ['--no-experimental-webstorage'] : [];
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5000' } },
  // unit tests (npm test): run in a simulated browser (jsdom)
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: false,
    poolOptions: { forks: { execArgv: nodeStorageOff } },
    fileParallelism: false, // one file at a time keeps the output in order
    coverage: { include: ['src/**/*.{js,jsx}'], exclude: ['src/test/**', 'src/main.jsx', 'src/**/*.test.{js,jsx}'], reporter: ['text', 'html'] }
  }
});
