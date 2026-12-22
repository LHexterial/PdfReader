import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { API } from 'typescript/unstable/sync';
import { SyntaxKind, type Node } from 'typescript/unstable/ast';
import { describe, expect, it } from 'vitest';

// Phase 28 brief §6.7 and work order WP0 step 5. Paths are repository-relative with forward slashes.
const root = process.cwd();

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [relative(root, path).split('\\').join('/')];
  });
}

function stripComments(source: string, file: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return file.endsWith('.css') || file.endsWith('.svg') ? withoutBlocks : withoutBlocks.replace(/(?<!:)\/\/[^\n]*/g, '');
}

// ── The `title=` ratchet (brief R3) ─────────────────────────────────────────────────────────────────────────────
// A DOM `title` shows the browser's tooltip, which Phase 28 replaces with the drawn one (roadmap R1). The ratchet
// counts `title` attributes on intrinsic JSX elements (a tag that is a lowercase identifier, such as `button`) and
// on `IconButton`, which spreads its props onto a `<button>`. Props named `title` on our own components are not
// DOM attributes. Allowed: `<title>` elements inside SVG (elements, not attributes) and an `<iframe>`'s title.
// JSX attributes can span lines, so the TypeScript 7 compiler API parses every file instead of a regex.
// WP0 recorded 48 sites at 97a9b96 (57 `title=` in all, 9 of them component props). WP2 lowers this to 0.
const TITLE_ATTRIBUTE_SITES = 0;
const DOM_SPREADING_COMPONENTS = new Set(['IconButton']);
const TITLE_ALLOWED_ON = new Set(['iframe']);

interface TitleSite { file: string; line: number; tag: string }

function findTitleAttributes(): { sites: TitleSite[]; parsed: string[] } {
  const api = new API({ cwd: root });
  try {
    const snapshot = api.updateSnapshot({ openProjects: [join(root, 'tsconfig.json')] });
    const project = snapshot.getProject(join(root, 'tsconfig.json')) ?? snapshot.getProjects()[0];
    const sites: TitleSite[] = [];
    const parsed: string[] = [];
    for (const file of walk('src').filter(path => path.endsWith('.tsx'))) {
      const sourceFile = project.program.getSourceFile(resolve(root, file));
      if (!sourceFile) continue;
      parsed.push(file);
      const text = sourceFile.text;
      const visit = (node: Node): void => {
        if (node.kind === SyntaxKind.JsxAttribute) {
          const attribute = node as Node & { name: Node };
          if (attribute.name.getText(sourceFile) === 'title') {
            const element = node.parent.parent as Node & { tagName: Node };
            const tag = element.tagName.getText(sourceFile);
            const intrinsic = /^[a-z][\w-]*$/.test(tag);
            if ((intrinsic && !TITLE_ALLOWED_ON.has(tag)) || DOM_SPREADING_COMPONENTS.has(tag)) {
              sites.push({ file, line: text.slice(0, node.getStart(sourceFile)).split('\n').length, tag });
            }
          }
        }
        node.forEachChild(visit);
      };
      visit(sourceFile);
    }
    return { sites, parsed };
  } finally {
    api.close();
  }
}

describe('Phase 28 title ratchet (R3)', () => {
  it('never grows the number of DOM title attributes', () => {
    const { sites, parsed } = findTitleAttributes();
    // Every .tsx under src must be part of the program, or a new file could hide a title from the ratchet.
    expect(parsed.sort()).toEqual(walk('src').filter(path => path.endsWith('.tsx')).sort());
    const listed = sites.map(site => `${site.file}:${site.line} <${site.tag} title>`);
    expect(sites.length, listed.join('\n')).toBeLessThanOrEqual(TITLE_ATTRIBUTE_SITES);
  }, 40_000);
});

// ── No hex colours in components and styles ─────────────────────────────────────────────────────────────────────
// Today's offenders at 97a9b96, counted after comments are removed. tokens.css defines the colour tokens; the
// ornament mask is a luminance mask, not a colour. No other file may gain a hex colour (brief §4.6).
const HEX = /#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{3,4})\b/gi;
const HEX_BASELINE: Record<string, number> = {
  'src/styles/tokens.css': 139,
  'src/components/ornaments/ornaments.css': 1,
};

describe('Phase 28 hex guard', () => {
  const files = [...walk('src/components'), ...walk('src/styles')].filter(path => /\.(?:tsx?|css|svg)$/.test(path));
  it('scans the component and style trees', () => {
    expect(files.length).toBeGreaterThan(200);
  });
  for (const file of files) {
    it(`adds no hex colour to ${file}`, () => {
      const found = stripComments(readFileSync(file, 'utf8'), file).match(HEX) ?? [];
      expect(found.length, found.join(' ')).toBeLessThanOrEqual(HEX_BASELINE[file] ?? 0);
    });
  }
});

// ── Phase 28's new files (brief §3.1, "NEW") ────────────────────────────────────────────────────────────────────
// Every file the phase added (WP13 took the list from git, since some landed under other names than planned).
// Nothing in this phase is AI (no Sparkles), makes sound or speech, or renders
// HTML from strings (PDF text is untrusted, brief §4.9).
const NEW_FILES = [
  'src/components/annotations/ColorMeaningsEditor.tsx',
  'src/components/annotations/meanings.css',
  'src/components/annotations/MeaningsSwitch.tsx',
  'src/components/annotations/meaningTag.css',
  'src/components/icons/craft.tsx',
  'src/components/layout/commandIcons.ts',
  'src/components/layout/CommandMenuRows.tsx',
  'src/components/layout/pageFinder.css',
  'src/components/layout/PageFinder.tsx',
  'src/components/layout/tooltip.css',
  'src/components/layout/tooltipHost.ts',
  'src/components/layout/TooltipView.tsx',
  'src/components/ornaments/art/empty-second-pass.svg',
  'src/components/ornaments/art/spot-color-meanings.svg',
  'src/components/ornaments/art/spot-lookup-history.svg',
  'src/components/translation/colorHintLine.css',
  'src/components/translation/ColorHintLine.tsx',
  'src/components/translation/LookupHistory.tsx',
  'src/components/translation/lookups.css',
  'src/components/translation/lookupTimesLine.css',
  'src/components/translation/LookupTimesLine.tsx',
  'src/components/translation/selectionUnitLabel.css',
  'src/components/translation/SelectionUnitLabel.tsx',
  'src/components/viewer/dragQuote.css',
  'src/components/viewer/ink.css',
  'src/components/viewer/pass/PassChip.tsx',
  'src/components/viewer/pass/pass.css',
  'src/components/viewer/pass/PassLayer.tsx',
  'src/components/viewer/pass/passSession.ts',
  'src/components/viewer/pass/usePassKeys.ts',
  'src/components/viewer/placeholders.css',
  'src/components/viewer/PlaceholderSlips.tsx',
  'src/components/viewer/QuoteGrip.tsx',
  'src/components/viewer/ScrubCard.tsx',
  'src/components/viewer/scrub.css',
  'src/components/viewer/selectionState.ts',
  'src/components/viewer/skim/PageShade.tsx',
  'src/components/viewer/skim/pane.ts',
  'src/components/viewer/useCommentPreview.ts',
  'src/components/viewer/useDragQuote.ts',
  'src/components/vocab/reviewStack.ts',
  'src/core/commands/annotations.ts',
  'src/core/commands/catalogue.ts',
  'src/core/commands/location.ts',
  'src/core/commands/lookups.ts',
  'src/core/commands/meanings.ts',
  'src/core/commands/placeholders.ts',
  'src/core/commands/preview.ts',
  'src/core/commands/quote.ts',
  'src/core/commands/registry.ts',
  'src/core/commands/selection.ts',
  'src/core/commands/types.ts',
  'src/core/pdf/nextMatchIndex.ts',
  'src/core/pdf/pageLabels.ts',
  'src/core/pdf/passPlan.ts',
  'src/core/pdf/scrubPreview.ts',
  'src/core/phase28Contracts.ts',
  'src/core/storage/colorMeanings.ts',
  'src/core/storage/lookupHistory.ts',
  'src/core/text/dragQuote.ts',
  'src/core/text/pageQuery.ts',
  'src/core/text/selectionUnits.ts',
  'src/store/annotationGhosts.ts',
  'src/store/lookupsView.ts',
  'src/store/meaningsView.ts',
  'src/store/passView.ts',
  'src/store/placeholderPanes.ts',
  'src/store/placeholdersView.ts',
];

describe('Phase 28 new files', () => {
  for (const file of NEW_FILES) {
    it(`keeps ${file} free of AI marks, sound, speech and HTML strings`, () => {
      const code = stripComments(readFileSync(file, 'utf8'), file);
      expect(code).not.toMatch(/\bSparkles\b/);
      expect(code).not.toMatch(/speechSynthesis|SpeechRecognition|\bnew\s+Audio\s*\(|\bAudioContext\b/);
      expect(code).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
    });
  }
});

// ── The command layer calls no AI (brief R11, §4.1 rule 6) ──────────────────────────────────────────────────────
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

function isAiModule(target: string): boolean {
  return /^src\/core\/translation\/ai[^/]*$/.test(target)
    || /^src\/core\/ask(?:\/|$)/.test(target)
    || /(?:^|\/)ai(?:\/|$)/.test(target);
}

describe('Phase 28 command layer', () => {
  it('recognises the AI paths it must avoid', () => {
    expect(isAiModule('src/core/translation/aiProvider')).toBe(true);
    expect(isAiModule('src/core/ask/thread')).toBe(true);
    expect(isAiModule('src/components/ai/Panel')).toBe(true);
    expect(isAiModule('src/core/translation/coreLexicon')).toBe(false);
    expect(isAiModule('src/core/pdf/pageText')).toBe(false);
  });

  it('imports nothing from translation AI, Ask or any ai/ folder', () => {
    const offenders: string[] = [];
    for (const file of walk('src/core/commands').filter(path => /\.tsx?$/.test(path))) {
      const code = stripComments(readFileSync(file, 'utf8'), file);
      for (const [, specifier] of code.matchAll(IMPORT)) {
        const target = specifier.startsWith('.') ? posix.normalize(posix.join(dirname(file), specifier)) : specifier;
        if (isAiModule(target.replace(/\.(?:tsx?|js)$/, ''))) offenders.push(`${file} → ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ── android-port is on hold ─────────────────────────────────────────────────────────────────────────────────────
const gitAvailable = spawnSync('git', ['rev-parse', '--is-inside-work-tree']).status === 0;
it.skipIf(!gitAvailable)('leaves android-port untouched since the phase began (eeebc03)', () => {
  expect(execFileSync('git', ['diff', '--name-only', 'eeebc0376473327add626c040744295e1abace96',
    '--', 'android-port/'], { encoding: 'utf8' })).toBe('');
});
