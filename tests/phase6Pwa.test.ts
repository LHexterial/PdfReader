// @vitest-environment jsdom

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { consumeLaunchQueue, registerServiceWorker } from '../src/platform/pwa';
import { getReaderShortcut } from '../src/utils/shortcuts';

// One production build serves both build checks, so the suite never runs two builds in parallel with its timings.
let build: Promise<string> | undefined;
const builtDist = () => build ??= mkdtemp(join(tmpdir(), 'lexipdf-pwa-test-')).then(async (outDir) => {
  await promisify(execFile)(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir',
  ], { timeout: 30_000, env: { ...process.env, NODE_ENV: 'production' } }).catch((error: Error & { stderr?: string; signal?: string }) => {
    throw new Error(`vite build failed (${error.signal ?? 'exit'}): ${error.stderr?.slice(-2000) ?? error.message}`);
  });
  return outDir;
});
afterAll(async () => {
  if (build) await rm(await build.catch(() => ''), { recursive: true, force: true });
});

afterEach(() => {
  delete window.launchQueue;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 6 PWA registration & File Handling API', () => {
  it('builds a shell-only precache and emits the workers and heavy chunks for on-demand loading', async () => {
    const outDir = await builtDist();
    {
      const [html, swSource, icons, assets, pdfAssets] = await Promise.all([
        readFile(join(outDir, 'index.html'), 'utf8'),
        readFile(join(outDir, 'sw.js'), 'utf8'),
        readdir(join(outDir, 'icons')),
        readdir(join(outDir, 'assets')),
        readdir(join(outDir, 'pdf-assets')),
      ]);
      const shell = new DOMParser().parseFromString(html, 'text/html');
      const entryAssets = [...shell.querySelectorAll('link[href], script[src]')]
        .map((node) => (node.getAttribute('href') ?? node.getAttribute('src'))!);
      // The security policy leads the head, so it governs every script and link, and no script is inline.
      const policy = createRequire(import.meta.url)('../desktop/lib.cjs').CONTENT_SECURITY_POLICY;
      expect(shell.head.firstElementChild?.getAttribute('http-equiv')).toBe('Content-Security-Policy');
      expect(shell.head.firstElementChild?.getAttribute('content')).toBe(policy);
      expect([...shell.querySelectorAll('script')].every((node) => node.src && !node.textContent)).toBe(true);
      // The character set must still fall within the first 1,024 bytes.
      expect(html.slice(0, 1024)).toMatch(/<meta charset="UTF-8"/i);
      const coreAssets: string[] = JSON.parse(swSource.match(/const CORE_ASSETS = (\[[\s\S]*?\]);/)![1]);
      expect(coreAssets.toSorted()).toEqual([...new Set([
        './', './index.html', ...icons.map((icon) => `./icons/${icon}`), ...entryAssets,
      ])].sort());
      expect(coreAssets).toEqual(expect.arrayContaining([
        './manifest.webmanifest', './favicon.svg', './icons/icon-192.png',
        expect.stringMatching(/^\.\/assets\/index-.*\.js$/), expect.stringMatching(/^\.\/assets\/index-.*\.css$/),
      ]));
      expect(shell.querySelectorAll('link[rel=modulepreload]').length).toBeGreaterThan(0);
      for (const prefix of [
        'pdf.worker', 'pdf.renderer', 'pdfInteropWorker', 'exportPdf', 'importPdfAnnotations', 'katex', 'syncEngine',
        'WorkspaceBackupModal', 'TranslationSettingsModal', 'ShortcutsModal',
        'coreLexicon', 'LeftSidebar', 'RightInspector', 'SelectionPopover', 'AnnotationPopover', 'FocusSearchBar', 'BufferListPopover-',
        'EmptyIllustrations-', 'ToolbarCustomizeTray-',
        'SessionEndCard-', 'sessionImage-', 'EyeRestCard-', 'AutoScrollControl-', 'reading-',
        'WelcomeScene-', 'WelcomeOrnaments-', 'FirstStepsArt-', 'AidPreview-', 'spot-vocabulary-',
        'sessionSeal-', 'SplitOpening-', 'TornPageArt-', 'AboutPane-', 'page-mark-', 'package-',
      ]) {
        expect(assets.some((asset) => asset.startsWith(prefix))).toBe(true);
        expect(coreAssets.some((asset) => asset.startsWith(`./assets/${prefix}`))).toBe(false);
      }
      expect(assets).toEqual(expect.arrayContaining([
        expect.stringMatching(/^BufferListPopover-.*\.js$/),
        expect.stringMatching(/^BufferListPopover-.*\.css$/),
        expect.stringMatching(/^ToolbarCustomizeTray-.*\.js$/),
        expect.stringMatching(/^ToolbarCustomizeTray-.*\.css$/),
        expect.stringMatching(/^EmptyIllustrations-.*\.js$/),
        expect.stringMatching(/^EmptyIllustrations-.*\.css$/),
      ]));
      const mainJs = await readFile(join(outDir, entryAssets.find((asset) => /\/index-.*\.js$/.test(asset))!), 'utf8');
      const mainCss = await readFile(join(outDir, entryAssets.find((asset) => /\/index-.*\.css$/.test(asset))!), 'utf8');
      expect(Buffer.byteLength(mainJs)).toBeLessThan(500_000);
      expect(Buffer.byteLength(mainCss)).toBeLessThanOrEqual(136_700);
      expect(mainJs).not.toContain('toolbar-tray-cell');
      expect(mainCss).not.toMatch(/\.toolbar-(?:tray|edit-scrim)\b/);
      expect(pdfAssets.toSorted()).toEqual(['cmaps', 'iccs', 'standard_fonts', 'wasm']);
      expect(coreAssets.some((asset) => /^\.\/(?:pdf-assets\/|assets\/KaTeX_)/.test(asset))).toBe(false);
      expect(swSource).toMatch(/const CACHE_NAME = "lexipdf-shell-[a-f0-9]{12}"/);
    }
  }, 40_000);

  it('notifies update handle for waiting service worker and posts SKIP_WAITING on applyUpdate', async () => {
    const postMessage = vi.fn();
    const listeners = new Map<string, Set<EventListener>>();
    const mockSwContainer = {
      controller: {},
      register: vi.fn(async () => ({
        waiting: { postMessage },
        installing: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      addEventListener: vi.fn((type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: mockSwContainer });

    const onUpdate = vi.fn();
    const dispose = registerServiceWorker(onUpdate, { enabled: true, swUrl: './sw.js' });
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));

    const handle = onUpdate.mock.calls[0][0];
    handle.applyUpdate();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    dispose();
  });

  it.each([
    { name: 'an initial claim followed by an update', priorController: null },
    { name: 'an update with an existing controller', priorController: {} },
  ])('reloads exactly once for $name', ({ priorController }) => {
    const reload = vi.fn();
    const serviceWorker = Object.assign(new EventTarget(), {
      controller: priorController,
      register: vi.fn(async () => ({
        waiting: null,
        installing: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('navigator', { serviceWorker });
    const dispose = registerServiceWorker(vi.fn(), { enabled: true });
    const changeController = () => {
      serviceWorker.controller = {};
      serviceWorker.dispatchEvent(new Event('controllerchange'));
    };

    try {
      if (!priorController) {
        changeController();
        expect(reload).not.toHaveBeenCalled();
      }
      changeController();
      expect(reload).toHaveBeenCalledTimes(1);
      changeController();
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
    }
  });

  it('consumes OS file handles from window.launchQueue', async () => {
    let consumer: ((params: { files?: Array<{ getFile(): Promise<File> }> }) => void) | undefined;
    window.launchQueue = {
      setConsumer(fn) {
        consumer = fn;
      },
    };
    const received = vi.fn();
    consumeLaunchQueue(received);
    expect(consumer).toBeDefined();

    const file = new File(['%PDF-1.7'], 'opened-from-os.pdf', { type: 'application/pdf' });
    consumer!({ files: [{ getFile: async () => file }] });
    await vi.waitFor(() => expect(received).toHaveBeenCalledWith([file]));
  });

  it('maps Phase 6 keyboard shortcuts for bookmarks, history, and tabs', () => {
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'b' }))).toEqual({ command: 'bookmark' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))).toEqual({ command: 'history-back' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }))).toEqual({ command: 'history-forward' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: '3', altKey: true }))).toEqual({ command: 'switch-tab', index: 2 });
  });
});

it('limits the complete first-load JavaScript set against v0.13 (R38)', async () => {
  const dist = await builtDist();
  {
    const html = await readFile(join(dist, 'index.html'), 'utf8');
    const shell = new DOMParser().parseFromString(html, 'text/html');
    const scripts = new Set([...shell.querySelectorAll('script[src], link[rel~="modulepreload"], link[rel~="preload"]')]
      .map(node => node.getAttribute('src') ?? node.getAttribute('href') ?? '')
      .map(url => new URL(url, 'https://localhost/').pathname)
      .filter(path => path.endsWith('.js') && !/\/(en|message)-[\w-]{8}\.js$/.test(path)));
    expect([...scripts]).toContainEqual(expect.stringMatching(/\/index-.*\.js$/));
    expect(scripts.size).toBeGreaterThan(1);
    const sizes = await Promise.all([...scripts].map(async path => (await readFile(join(dist, path))).length));
    // A ratchet, not an allowance. v0.13 baseline 749,093 B. Phase 23 measured 755,068 B and locked the next
    // 256 B step (R38). A later phase that adds first-load code raises this in its own change, within its own
    // budget, and records why (design/phase23/evidence/FX3/notes.md, "The first-load guard is a ratchet").
    // Phase 24 measured 756,638 B at WP12 (+1,455 B over 755,183 B at its start, inside its 4,096 B allowance, brief §4.3) and
    // locked the next 256 B step (design/phase24/evidence/WP12/notes.md, "Sizes").
    // Phase 28 starts at 756,626 B and allows 2,048 B, all for WP2's tooltip host (design/phase28/brief.md §4.3).
    // WP7 measured 758,821 B. The startup script lists the name of every lazy chunk (40 to 60 B each), and WP8 to WP12 still
    // add some, so the owner approved a measured raise of 1,024 B (design/phase28/evidence/WP7/notes.md, "Sizes").
    // WP8 measured 761,943 B (+3,029 B): the toolbar's colour dots carry the reader's names from the start, so the store
    // and the menu row load with them (design/phase28/evidence/WP8/notes.md, "Sizes"). Raised by 3,072 B.
    // WP9 measured 764,504 B (+1,649 B): App ends the pass with skim and shows its chip, so the small pass store moves to the
    // startup, and six lazy files add their names (design/phase28/evidence/WP9/notes.md, "Sizes"). Raised by 2,048 B.
    // WP13 measured the release at 764,504 B (+7,878 B over the phase's start) and locked the next 256 B step
    // (design/phase28/evidence/WP13/notes.md, "Sizes").
    // Phase 29 brief §4.3 reserves 512 B for store seams, descriptors and the save-layout shortcut. WP10 ratchets it.
    // WP4 measured 765,271 B: the store tells which pane Open beside replaces, and four shared chunks add their names
    // (design/phase29/evidence/WP4/notes.md, "Sizes"). Raised by one 256 B step.
    // WP5 measured 765,677 B: the Connections view loads when it is asked for, and the startup only learns the names of the files
    // it shares (design/phase29/evidence/WP5/notes.md, "Sizes"). Raised by two 256 B steps.
    // WP10 measured the release at 765,677 B (+1,173 B over Phase 28's release) and locked the next 256 B step
    // (design/phase29/evidence/WP10/notes.md, "Sizes").
    // Closing into the Library measured 765,789 B (design/phase29/evidence/shelf-return/notes.md) and the ⋯ menu that stays open for
    // settings 765,816 B, each on its own; together 765,928 B. Raised by one 256 B step.
    // Phase 30 allows 1,024 B (plans/30-phase30-continuity.md §6). WP4 measured 766,095 B: App keeps closing panels mounted for
    // their exit (design/phase30/evidence/WP4/notes.md). Raised by one 256 B step.
    // WP13 and the v0.18.0 release measured 765,980 B (+52 B over the phase's start) and lock the next 256 B step
    // (design/phase30/evidence/WP13/notes.md).
    // The Phase 25-31 redesign measured 766,272 B against 766,201 B before it (+71 B): the startup names two more shared lazy
    // files, the ask icons and the answer renderer the notebook now uses too (design/phase31/README.md, "Size").
    // Raised by one 256 B step.
    expect(sizes.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThanOrEqual(766464);
  }
}, 40_000);
