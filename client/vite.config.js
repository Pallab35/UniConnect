import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react'; import { readFileSync } from 'node:fs';

// Node 22.4+ has its own experimental localStorage that hides the test browser's one: switch it off for tests
const [major, minor] = process.versions.node.split('.').map(Number);
const nodeStorageOff = major > 22 || (major === 22 && minor >= 4) ? ['--no-experimental-webstorage'] : [];
export default defineConfig({
  plugins: [react()],
  // the app version shown in the account menu: change "version" in package.json to raise it
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version) },
  server: { proxy: { '/api': 'http://localhost:5000' } },
  // ffmpeg starts its own worker file; pre-bundling would break the link to it
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  worker: { format: 'es' },
  build: {
    target: 'es2020',
    cssMinify: 'esbuild', // same CSS output as before the Vite 8 update
    // the photo and video converters are big, but only downloaded the first time someone needs them
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        // React and Socket.IO rarely change: keeping them in their own files means an app update
        // only re-downloads our own code, and phones keep the rest from their cache
        manualChunks: (id) =>
          /node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id) ? 'react'
          : /node_modules[\\/](socket\.io-client|engine\.io-client|socket\.io-parser|engine\.io-parser|@socket\.io|debug|ms|xmlhttprequest-ssl|ws)[\\/]/.test(id) ? 'socket'
          : undefined
      }
    }
  },
  // unit tests (npm test): run in a simulated browser (jsdom)
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: false,
    execArgv: nodeStorageOff,
    fileParallelism: false, // one file at a time keeps the output in order
    coverage: { include: ['src/**/*.{js,jsx}'], exclude: ['src/test/**', 'src/main.jsx', 'src/**/*.test.{js,jsx}'], reporter: ['text', 'html'] }
  }
});
