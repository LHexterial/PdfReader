import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { it, expect } from 'vitest';

// Ownership map in brief §3.1, including the styles loaded by each surface.
const files = [
  'src/types/pdf.ts',
  'src/types/citation.ts',
  'src/types/index.ts',
  'src/core/phase24Contracts.ts',
  'src/core/storage/db.ts',
  'src/core/storage/syncMerge.ts',
  'src/core/storage/backup.ts',
  'src/core/library/mergeLibrary.ts',
  'src/store/readerState.ts',
  'src/store/useAnnotationStore.tsx',
  'src/store/onceHints.ts',
  'src/store/marginNotesView.ts',
  'src/store/skimView.ts',
  'src/store/pagesView.ts',
  'src/store/citeView.ts',
  'src/store/lampLit.ts',
  'src/store/usePeekStore.ts',
  'src/utils/shortcuts.ts',
  'src/store/useReaderShortcuts.ts',
  'src/components/viewer/PdfViewer.tsx',
  'src/components/viewer/viewerLayout.ts',
  'src/components/viewer/MarginNotesLayer.tsx',
  'src/components/viewer/SkimLayer.tsx',
  'src/components/viewer/SkimChip.tsx',
  'src/components/viewer/PeekCard.tsx',
  'src/components/viewer/LedgerRow.tsx',
  'src/components/viewer/FollowTick.tsx',
  'src/components/viewer/PeekHost.tsx',
  'src/components/viewer/textReferences.ts',
  'src/components/viewer/AnnotationLayer.tsx',
  'src/components/viewer/ReadingLampLayer.tsx',
  'src/components/viewer/MarginMap.tsx',
  'src/components/viewer/useColumnView.ts',
  'src/components/viewer/marginNotes/MarginNote.tsx',
  'src/components/viewer/marginNotes/MarginEditor.tsx',
  'src/components/viewer/marginNotes/MarginTick.tsx',
  'src/components/viewer/marginNotes/TickCard.tsx',
  'src/components/viewer/marginNotes/measure.ts',
  'src/components/viewer/marginNotes/margin.css',
  'src/components/viewer/skim/useSkimKeys.ts',
  'src/components/viewer/skim/skim.css',
  'src/core/annotations/marginLayout.ts',
  'src/core/pdf/referenceIndex.ts',
  'src/core/pdf/citationLedger.ts',
  'src/core/pdf/pageFigures.ts',
  'src/core/pdf/peekRender.ts',
  'src/core/pdf/referenceLinks.ts',
  'src/core/pdf/citationMeta.ts',
  'src/core/pdf/skimPlan.ts',
  'src/core/pdf/abstract.ts',
  'src/core/text/spanRects.ts',
  'src/components/layout/LeftSidebar.tsx',
  'src/components/layout/FiguresPanel.tsx',
  'src/components/layout/figures.css',
  'src/components/layout/RightInspector.tsx',
  'src/components/layout/PaperOverview.tsx',
  'src/components/layout/overview.css',
  'src/components/layout/CiteDialog.tsx',
  'src/components/layout/cite.css',
  'src/components/layout/CiteHost.tsx',
  'src/components/layout/shellActions.tsx',
  'src/components/layout/TopBar.tsx',
  'src/components/layout/AidPreview.tsx',
  'src/components/layout/AmbienceSettingsPanel.tsx',
  'src/components/layout/ShortcutsModal.tsx',
  'src/components/translation/SelectionAnnotationActions.tsx',
  'src/components/annotations/NoteCommentField.tsx',
  'src/components/library/LibraryCard.tsx',
  'src/App.tsx',
  'src/i18n/en.ts',
  'src/i18n/zh-CN.ts',
];

// Owner-approved baseline at 95241f2. Match whole raw lines once per file.
const baseline: Record<string, string[]> = {
  'src/App.tsx': ["const themeColors = { light: '#f6f4ee', sepia: '#ece4d3', dark: '#1f1e1c' };"],
  'src/core/pdf/pageFigures.ts': ["  if (color.toLowerCase() === '#fff') return true;"],
  'src/core/pdf/peekRender.ts': [
    "    context.fillStyle = '#ffffff';",
    "        canvas, viewport, background: '#ffffff',",
  ],
};

for (const file of files) {
  it.skipIf(!existsSync(file))(`guards ${file}`, () => {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    for (const original of baseline[file] ?? []) {
      const index = lines.indexOf(original);
      if (index >= 0) lines[index] = '';
    }
    const source = lines.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const code = file.endsWith('.css') ? source : source.replace(/(?<!:)\/\/[^\n]*/g, '');
    expect(code).not.toMatch(/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b/i);
    expect(code).not.toMatch(/\bSparkles\b/);
    expect(code).not.toMatch(/speechSynthesis|SpeechRecognition|new\s+Audio\s*\(/);
    expect(code).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    if (file.endsWith('.css')) expect(code).not.toMatch(/\d(?:ms|s)\b/i);
  });
}

const gitAvailable = spawnSync('git', ['rev-parse', '--is-inside-work-tree']).status === 0;
it.skipIf(!gitAvailable)('leaves android-port untouched since the phase began', () => {
  expect(execFileSync('git', ['diff', '--name-only', '95241f2ce3b625676e2ab47717a57ad410dc21ed',
    '--', 'android-port/'], { encoding: 'utf8' })).toBe('');
});
