import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Brief §3.1. WP11 removes skipIf once all work orders have landed.
const inDir = (dir: string, files: string) => files.trim().split(/\s+/).map((file) => `src/${dir}/${file}`);
const sources = [
  'src/App.tsx',
  ...inDir('types', 'pdf.ts library.ts search.ts backup.ts'),
  ...inDir('core/search', `
    tokenize.ts textIndex.ts textIndexWorker.ts textIndexer.ts textIndexClient.ts
    catalogue.ts query.ts deskSearch.ts recentSearches.ts
  `),
  ...inDir('core/library', 'mergeLibrary.ts libraryModel.ts collections.ts reattach.ts'),
  ...inDir('core/storage', 'db.ts syncMerge.ts backup.ts'),
  ...inDir('store', `
    libraryView.ts deskSearchView.ts onceHints.ts useReaderStore.tsx readerState.ts useReadingSessionStore.tsx
    useLibrary.ts pendingRemoval.ts useDeskSearch.ts useReaderShortcuts.ts
  `),
  ...inDir('components/library', `
    DeskRuntime.tsx IndexerRuntime.tsx CacheNotices.tsx LibraryView.tsx LibraryCard.tsx ReadingLog.tsx library.css
    CollectionTabs.tsx CollectionsPopover.tsx CollectionTabs.css LibraryCardDrop.tsx LibraryCardDrop.css
  `),
  ...inDir('components/layout', `
    WelcomeScreen.tsx CommandPalette.tsx CommandPalette.css DeskSearchResults.tsx deskSearch.css
    shellActions.tsx SettingsDialog.tsx ShortcutsModal.tsx
  `),
  'src/utils/shortcuts.ts',
  ...inDir('styles', 'app.css tokens.css'),
  ...inDir('i18n', 'en.ts zh-CN.ts'),
  ...inDir('components/icons', 'index.tsx EmptyIllustrations.tsx'),
  ...inDir('components/ornaments/art', 'library-shelf.svg pin-lozenge.svg spot-text-index.svg'),
  'src/components/ornaments/motifs/crosshatch.css',
  'tests/fixtures/library200.ts',
];

for (const path of sources) {
  it.skipIf(!existsSync(path))(`checks Phase 23 source rules in ${path}`, () => {
    const source = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
    const code = /\.tsx?$/.test(path) ? source.replace(/(^|\s)\/\/.*$/gm, '') : source;
    const colors = path === 'src/App.tsx'
      ? code.replace(/^const themeColors = \{ light: '#f6f4ee', sepia: '#ece4d3', dark: '#1f1e1c' \};$/m, '')
      : code;
    if (path !== 'src/styles/tokens.css') expect(colors).not.toMatch(/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b/i);
    expect(code).not.toMatch(/\bimport\b[^;]*\bSparkles\b/);
    expect(code).not.toMatch(/speechSynthesis|SpeechRecognition|\bnew\s+Audio\s*\(/);
    expect(code).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    if (path.endsWith('.css')) expect(code).not.toMatch(/\d(?:ms|s)\b/i);
  });
}
