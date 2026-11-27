import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const pdfjs = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));

function walkFiles(dir: string, root: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkFiles(full, root));
    } else {
      results.push('./' + relative(root, full).replaceAll('\\', '/'));
    }
  }
  return results;
}

function buildServiceWorkerSource(version: string, coreAssets: string[]): string {
  return `const CACHE_NAME = ${JSON.stringify(`lexipdf-shell-${version}`)};
const CORE_ASSETS = ${JSON.stringify(coreAssets, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('lexipdf-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.cache === 'no-store' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  // Never intercept cross-origin translation, dictionary, or AI provider requests.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
`;
}

function lexipdfPwaPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'lexipdf-native-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = walkFiles(outDir, outDir)
        .filter((file) => file !== './sw.js')
        .sort();
      // Precache app shell, JS/CSS chunks, fonts, manifest, and icons; pdf-assets cache lazily on first read.
      const coreAssets = [
        './',
        ...files.filter((file) => !file.startsWith('./pdf-assets/')),
      ];
      const hash = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'), buildServiceWorkerSource(hash, coreAssets), 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map((directory) => ({
        src: join(pdfjs, directory).replaceAll('\\', '/'),
        dest: 'pdf-assets',
      })),
    }),
    lexipdfPwaPlugin(),
  ],
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
  },
});
