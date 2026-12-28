import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const { CONTENT_SECURITY_POLICY } = createRequire(import.meta.url)('./desktop/lib.cjs') as { CONTENT_SECURITY_POLICY: string };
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

function findShellAssets(html: string, files: readonly string[]): string[] {
  const builtFiles = new Set(files);
  const assets = new Set(['./', './index.html', ...files.filter((file) => file.startsWith('./icons/'))]);
  for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
    for (const [, , url] of tag.matchAll(/\s(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) continue;
      const file = './' + url.replace(/^(?:\.\/|\/)/, '').split(/[?#]/, 1)[0];
      if (builtFiles.has(file)) assets.add(file);
    }
  }
  return [...assets];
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
      const html = readFileSync(join(outDir, 'index.html'), 'utf8');
      const coreAssets = findShellAssets(html, files);
      const hash = createHash('sha256');
      for (const file of files) {
        const contentsHash = createHash('sha256').update(readFileSync(join(outDir, file))).digest();
        hash.update(file).update('\0').update(contentsHash);
      }
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'), buildServiceWorkerSource(version, coreAssets), 'utf8');
    },
  };
}

// The dev server goes without: hot reload needs an inline script and a websocket.
function securityPolicyPlugin(): Plugin {
  return {
    name: 'lexipdf-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
      // First in the head, so it governs every script and link after it.
      injectTo: 'head-prepend',
    }],
  };
}

export default defineConfig({
  base: './',
  resolve: {
    // Match the compatible PDF worker and renderer used by pdfWorker.ts.
    alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }],
  },
  server: { watch: { ignored: ['**/android-port/**'] } },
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
    securityPolicyPlugin(),
    viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map((directory) => ({
        src: join(pdfjs, directory).replaceAll('\\', '/'),
        dest: `pdf-assets/${directory}`,
        rename: { stripBase: true },
      })),
    }),
    lexipdfPwaPlugin(),
  ],
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    // Design kits carry their own checks for Node's runner (npm run test:design).
    exclude: [...configDefaults.exclude, 'android-port/**', '.claude/**', 'design/**'],
  },
});
