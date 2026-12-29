import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { SECURITY_HEADER_VALUES, buildDevCspHeader } from '../../packages/shared/src/constants/security.js';

const DEV_SECURITY_HEADERS = { ...SECURITY_HEADER_VALUES, 'Content-Security-Policy': buildDevCspHeader() };

function securityHeadersPlugin() {
  const applyHeaders = (headers: Record<string, string>) => (_req: any, res: any, next: () => void) => {
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.removeHeader('X-Powered-By');
    res.removeHeader('Server');
    res.removeHeader('X-XSS-Protection');
    next();
  };
  return {
    name: 'oomfy-security-headers',
    configureServer(s: any) { s.middlewares.use(applyHeaders(DEV_SECURITY_HEADERS)); },
    configurePreviewServer(s: any) { s.middlewares.use(applyHeaders(SECURITY_HEADER_VALUES)); },
    writeBundle(options: { dir?: string }) {
      const outDir = options.dir || path.resolve(process.cwd(), 'dist');
      const lines = [
        '/*',
        ...Object.entries(SECURITY_HEADER_VALUES).map(([k, v]) => `  ${k}: ${v}`),
        '', '/index.html', '  Cache-Control: no-cache, max-age=0, must-revalidate',
        '', '/sw.js', '  Cache-Control: no-cache, max-age=0, must-revalidate',
        '', '/assets/*', '  Cache-Control: public, max-age=31536000, immutable',
      ];
      fs.writeFileSync(path.join(outDir, '_headers'), `${lines.join('\n')}\n`, 'utf-8');
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, path.resolve(process.cwd(), '../..'), '');
  const turnstileSiteKey = (rootEnv.VITE_TURNSTILE_SITE_KEY || rootEnv.TURNSTILE_SITE_KEY || '').trim();
  const apiProxyTarget = (process.env.VITE_PROXY_TARGET || rootEnv.VITE_PROXY_TARGET || 'http://localhost:4000').trim();

  return {
  base: '/',
  plugins: [react(), securityHeadersPlugin()],
  define: {
    'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(turnstileSiteKey),
  },
  resolve: {
    alias: { '@oomfy/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) },
  },
  envDir: '../../',
  server: {
    port: 5173,
    headers: DEV_SECURITY_HEADERS,
    ...(process.env.CHOKIDAR_USEPOLLING === 'true' ? { watch: { usePolling: true } } : {}),
    proxy: {
      '^/(auth|members|publications|timeline|topics|invites|legal|interactions|bookmarks|follows|notifications|chats|sessions|aux|settings|reports|staff|admin|radios|health|api)': {
        target: apiProxyTarget,
        changeOrigin: true,
        bypass: (req) => {
          if (req.headers.accept?.includes('text/html')) return '/index.html';
        },
      },
      '/socket.io': { target: apiProxyTarget, ws: true },
    },
  },
  preview: {
    host: true,
    port: Number(process.env.PORT) || 5173,
    headers: SECURITY_HEADER_VALUES,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-router') || id.includes('\\react\\') || id.includes('/react/') || id.includes('react-dom')) return 'vendor-react';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('@tanstack') || id.includes('zustand') || id.includes('socket.io') || id.includes('zod')) return 'vendor-data';
        },
      },
    },
  },
  test: { globals: true, environment: 'jsdom', setupFiles: './src/setupTests.ts' },
  };
});
