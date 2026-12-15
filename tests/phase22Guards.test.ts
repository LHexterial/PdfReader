import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Brief §3.1, grouped by directory. WP11 removed skipIf: every Phase 22 file must exist and pass.
const inDir = (dir: string, files: string) => files.trim().split(/\s+/).map((file) => `src/${dir}/${file}`);
const sources = [
  'src/App.tsx',
  ...inDir('types', 'index.ts vocab.ts glossary.ts text.ts pdf.ts backup.ts translation.ts'),
  ...inDir('components/learning', 'LearningRuntime.tsx VocabularyRuntime.tsx GlossaryRuntime.tsx'),
  ...inDir('store', `
    useReaderStore.tsx readerState.ts wordMarkSources.ts onceHints.ts useWordMarks.ts
    useVocabStore.tsx useKnownWords.tsx useGlossary.ts usePeekStore.ts glossaryView.ts
    useReaderShortcuts.ts useTranslationStore.tsx bilingualTranslation.ts
  `),
  'src/utils/shortcuts.ts',
  ...inDir('core/storage', 'db.ts syncMerge.ts backup.ts'),
  ...inDir('core/vocab', `
    contextsRead.ts vocabularyPreferences.ts mergePhase22.ts contexts.ts wordMarks.ts
    wordTiers.ts knownWords.ts readingLevel.ts
  `),
  ...inDir('core/text', 'sentences.ts tokens.ts terms.ts'),
  ...inDir('core/pdf', 'pageText.ts paragraphCache.ts'),
  'src/core/glossary/glossaryPrompt.ts',
  ...inDir('core/translation', 'aiProvider.ts paragraphTranslation.ts router.ts'),
  ...inDir('components/viewer', 'wordGeometry.ts GlossLayer.tsx PdfPage.tsx TermPeek.tsx peek.css PeekCard.tsx PeekHost.tsx'),
  ...inDir('components/vocab', `
    ReviewDeck.tsx ReviewDeck.css ClozeCard.tsx clozeFace.ts PreviewDeck.tsx
    reviewDeckState.ts VocabPanel.tsx VocabList.css AlphaList.tsx ContextDetails.tsx VocabContexts.tsx
  `),
  ...inDir('components/layout', `
    firstStepsState.ts VocabularySettings.tsx VocabularySettings.css WhatsNewCard.tsx ReadingLevel.tsx ReadingLevel.css KnownWordsImport.tsx
    SettingsDialog.tsx shellActions.tsx RightInspector.tsx WelcomeScreen.tsx GlossaryPanel.tsx
    glossary.css LeftSidebar.tsx ShortcutsModal.tsx
  `),
  ...inDir('components/translation', `
    TranslationCard.tsx SelectionAnnotationActions.tsx PageBilingualPanel.tsx GlossaryUsedNote.tsx
  `),
  ...inDir('styles', 'tokens.css annotations.css'),
  ...inDir('components/icons', 'index.tsx EmptyIllustrations.tsx'),
  ...inDir('components/ornaments/art', 'context-primary.svg known-tick.svg spot-known-words.svg spot-words-first.svg words-first.svg'),
  ...inDir('i18n', 'en.ts zh-CN.ts'),
  ...inDir('data', 'wordTiers.json tierMeanings.json'),
  'scripts/build-word-tiers.mjs',
  'tests/fixtures/longPaper.ts',
];

for (const path of sources) {
  it(`checks Phase 22 source rules in ${path}`, () => {
    expect(existsSync(path), `${path} must exist`).toBe(true);
    const source = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[^]*?-->/g, '');
    const code = /\.[jt]sx?$|\.mjs$/.test(path) ? source.replace(/(^|\s)\/\/.*$/gm, '') : source;
    const colors = path === 'src/App.tsx'
      ? code.replace(/^const themeColors = \{ light: '#f6f4ee', sepia: '#ece4d3', dark: '#1f1e1c' \};$/m, '')
      : code;
    if (path !== 'src/styles/tokens.css') expect(colors).not.toMatch(/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b/i);
    if (path !== 'src/components/translation/TranslationCard.tsx')
      expect(code).not.toMatch(/\bimport\b[^;]*\bSparkles\b/);
    expect(code).not.toMatch(/speechSynthesis|SpeechRecognition|\bnew\s+Audio\s*\(/);
    if (path.endsWith('.css')) {
      let durations = code;
      if (path === 'src/components/vocab/ReviewDeck.css')
        durations = code.replace(/(?<![\w-])--review-cover-exit: 0s;/, '');
      if (path === 'src/styles/annotations.css')
        durations = code.replace(/(?<![\w-])sync-pulse 1\.5s\b/, '');
      expect(durations).not.toMatch(/\d(?:ms|s)\b/i);
    }
  });
}
