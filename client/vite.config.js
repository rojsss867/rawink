import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// The ONE .env lives in the project root. Vite reads it from there (envDir),
// and — by design — only exposes variables prefixed with VITE_ to browser code,
// so DB passwords, JWT secrets and SMTP credentials can never leak to the client.
const root = path.resolve(__dirname, '..');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');           // full root .env (used here, in Node, only)
  const apiPort    = env.PORT || 5000;
  const clientPort = Number(env.CLIENT_PORT) || 5173;
  const apiTarget  = env.VITE_DEV_API_TARGET || `http://localhost:${apiPort}`;

  return {
    envDir: root,
    plugins: [react()],
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 700,
    },
    server: {
      port: clientPort,
      strictPort: false,
      host: true,
      allowedHosts: true,
      proxy: {
        '/api':     { target: apiTarget, changeOrigin: true },
        '/uploads': { target: apiTarget, changeOrigin: true },
      },
    },
    preview: { port: clientPort },
  };
});
