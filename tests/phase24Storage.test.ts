import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { readerStorage, sanitizeDocumentMeta, libraryPreferences } from '../src/core/storage/db';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { mergeCitation } from '../src/core/library/mergeLibrary';
import { learningPreferences } from '../src/core/vocab/vocabularyPreferences';
import { sanitizeToolbarPreferences } from '../src/components/annotations/toolbarRegistry';
import { clampSidebarWidth, isBufferBarMode, DEFAULT_PREFERENCES, resolveAmbience } from '../src/store/readerState';
import { isDarkPaperMode } from '../src/utils/darkPaperMode';
import { clampZoomStepPercent } from '../src/core/pdf/zoom';
import type { ReaderPreferences, ResolvedAmbience, CitationRecord } from '../src/types';

const doc = { id: 'a', name: 'a.pdf', size: 12, numPages: 1, lastPage: 1, lastOpenedAt: 2 };
const record: CitationRecord = { type: 'article', title: 'A', authors: ['A B'], edited: ['title'], key: 'a', updatedAt: 2 };
const clear = { cleared: true, updatedAt: 3 } as const;

it('rejects invalid citations without rejecting the document', () => {
  for (const patch of [
    { type: 'other' }, { title: null }, { title: 'a'.repeat(501) }, { authors: 1 }, { authors: [1] },
    { authors: ['a'.repeat(201)] }, { authors: Array(101).fill('a') }, { year: 1799 }, { year: 2201 },
    { year: 2000.1 }, { year: null }, { key: '' }, { key: 'A' }, { key: 'a'.repeat(65) },
    { edited: ['title', 'title'] }, { edited: ['other'] }, { edited: null }, { updatedAt: Infinity },
    { cleared: true }, { cleared: false }, { venue: 4 }, { volume: null }, { pages: [] }, { doi: 2 },
    { arxiv: false }, { url: 'a'.repeat(301) },
  ]) expect(sanitizeDocumentMeta({ ...doc, citation: { ...record, ...patch } as CitationRecord })).toEqual(doc);
  expect(sanitizeDocumentMeta({ ...doc, citation: { ...clear, updatedAt: NaN } })).toEqual(doc);
  const citation = { ...record, year: 2200, authors: Array(100).fill('a'.repeat(200)), title: 'a'.repeat(500), url: 'a'.repeat(300) };
  expect(sanitizeDocumentMeta({ ...doc, citation }).citation).toEqual(citation);
});

it('merges independently of order including equal timestamps', () => {
  const later = { ...record, updatedAt: 4 };
  const larger = { ...record, title: 'B' };
  for (const [a,b,result] of [
    [undefined, undefined, undefined], [undefined, clear, clear], [record, undefined, record],
    [record, clear, clear], [later, clear, later], [record, larger, larger],
    [record, { ...clear, updatedAt: 2 }, record],
  ] as const) {
    expect(mergeCitation(a,b)).toEqual(result);
    expect(mergeCitation(b,a)).toEqual(result);
  }
});

it('round trips through reload, merge and replace with both preferences', async () => {
  const prefs = { ...DEFAULT_PREFERENCES, notesRoom: true, ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, marginNotes: 'ticks' as const } } };
  await readerStorage.writePreferences(prefs);
  await readerStorage.saveDocument({ ...doc, citation: record }, new Uint8Array(1));
  const file = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
  await readerStorage.updateDocumentMeta(doc.id, { citation: clear });
  await readerStorage.saveDocument(doc, new Uint8Array(1));
  await readerStorage.writePreferences(DEFAULT_PREFERENCES);
  await restoreWorkspaceBackup(file, 'merge');
  expect((await readerStorage.getDocument(doc.id))?.citation).toEqual(clear);
  await restoreWorkspaceBackup(file, 'replace');
  expect((await readerStorage.getDocument(doc.id))?.citation).toEqual(record);
  expect(await readerStorage.readPreferences()).toMatchObject({ notesRoom: true, ambience: prefs.ambience });
  await readerStorage.writePreferences({ ...prefs, notesRoom: 1 as unknown as boolean });
  expect(await readerStorage.readPreferences()).not.toHaveProperty('notesRoom');
  expect(resolveAmbience({}).paper.marginNotes).toBe('auto');
  await applyWorkspaceSync({ ...file, exportedAt: Date.now() + 10 }, Date.now() + 20);
  expect(await readerStorage.readPreferences()).toMatchObject({ notesRoom: true, ambience: prefs.ambience });
});

it('v0.14 retains every legacy preference', () => {
  const old = { ...DEFAULT_PREFERENCES, ambience: DEFAULT_AMBIENCE, trimMargins: true, doublePageCover: true,
    locale: 'zh-CN', bufferBar: 'auto', zoomStepPercent: 10, leftSidebarWidth: 300, rightInspectorWidth: 350,
    toolbar: { items: ['undo', 'note'], version: 1 }, glossary: [], library: { sort: 'name', view: 'grid' }, indexFullText: true,
    keepFigureColors: 'images', darkPaperMode: 'invert', darkPdfInvert: true };
  const modern = { ...old, notesRoom: true, ambience: { ...old.ambience, paper: { ...old.ambience.paper, marginNotes: 'ticks' } } };
  expect(sanitizeReaderPreferences(modern)).toStrictEqual(old);
});

// v0.14 fixture, including the nested ambience allowlist and defaults.
const LAMP_DIM_RANGE = { min: 0.25, max: 0.7 } as const;

const DEFAULT_AMBIENCE: ResolvedAmbience = {
  motion: 'system',
  delights: true,
  keepAwake: true,
  chapterCardDepth: 1,
  sectionProgress: true,
  lamp: { mode: 'off', dim: 0.45 },
  ruler: { enabled: false, lines: 1, tint: 'neutral' },
  warmth: { schedule: 'off', strength: 0.5, startMinutes: 19 * 60, endMinutes: 7 * 60 },
  paperTexture: false,
  fadingGloss: false,
  focusPreset: { lamp: true },
  marginMap: true,
  peek: { enabled: true, textReferences: true },
  rhythm: { endCard: true, eyeRest: 0 },
  tapZones: 'off',
  edgeDimmer: true,
  haptics: true,
  volumeKeys: 'off',
  paper: { inferOutline: true, cleanCopy: true, quoteFormat: 'plain', columnPaging: true },
};

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

function oneOf<T>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? value as T : fallback;
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function booleanOr(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

const MINUTES_PER_DAY = 24 * 60;

function sanitizeMinutes(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MINUTES_PER_DAY ? value : fallback;
}

/** Validates stored or imported ambience fields one by one, falling back to the defaults. */
function sanitizeAmbience(raw: unknown): ResolvedAmbience | undefined {
  if (!isRecord(raw)) return undefined;
  const value = raw;
  const defaults = DEFAULT_AMBIENCE;
  const motion = oneOf(value.motion, ['system', 'reduced', 'full'] as const, defaults.motion);
  const depth = oneOf(value.chapterCardDepth, [0, 1, 2] as const, defaults.chapterCardDepth);
  const flag = (key: 'delights' | 'keepAwake' | 'sectionProgress' | 'paperTexture' | 'fadingGloss' | 'edgeDimmer' | 'haptics') =>
    booleanOr(value[key], defaults[key]);
  const lamp = isRecord(value.lamp) ? value.lamp : {};
  const ruler = isRecord(value.ruler) ? value.ruler : {};
  const warmth = isRecord(value.warmth) ? value.warmth : {};
  const preset = isRecord(value.focusPreset) ? value.focusPreset : {};
  const peek = isRecord(value.peek) ? value.peek : {};
  const rhythm = isRecord(value.rhythm) ? value.rhythm : {};
  const paper = isRecord(value.paper) ? value.paper : {};
  const tapModes = ['off', 'screen', 'page'] as const;
  return {
    motion,
    delights: flag('delights'),
    keepAwake: flag('keepAwake'),
    chapterCardDepth: depth,
    sectionProgress: flag('sectionProgress'),
    lamp: {
      mode: oneOf(lamp.mode, ['off', 'follow-scroll', 'follow-pointer'] as const, defaults.lamp.mode),
      dim: boundedNumber(lamp.dim, LAMP_DIM_RANGE.min, LAMP_DIM_RANGE.max, defaults.lamp.dim),
    },
    ruler: {
      enabled: booleanOr(ruler.enabled, defaults.ruler.enabled),
      lines: oneOf(ruler.lines, [1, 2, 3] as const, defaults.ruler.lines),
      tint: oneOf(ruler.tint, ['neutral', 'accent', 'amber'] as const, defaults.ruler.tint),
    },
    warmth: {
      schedule: oneOf(warmth.schedule, ['off', 'evening', 'always'] as const, defaults.warmth.schedule),
      strength: boundedNumber(warmth.strength, 0, 1, defaults.warmth.strength),
      startMinutes: sanitizeMinutes(warmth.startMinutes, defaults.warmth.startMinutes),
      endMinutes: sanitizeMinutes(warmth.endMinutes, defaults.warmth.endMinutes),
    },
    paperTexture: flag('paperTexture'),
    fadingGloss: flag('fadingGloss'),
    focusPreset: {
      lamp: booleanOr(preset.lamp, defaults.focusPreset.lamp),
    },
    marginMap: booleanOr(value.marginMap, defaults.marginMap),
    peek: {
      enabled: booleanOr(peek.enabled, defaults.peek.enabled),
      textReferences: booleanOr(peek.textReferences, defaults.peek.textReferences),
    },
    rhythm: {
      endCard: booleanOr(rhythm.endCard, defaults.rhythm.endCard),
      eyeRest: oneOf(rhythm.eyeRest, [0, 20, 30, 45] as const, defaults.rhythm.eyeRest),
    },
    tapZones: oneOf(value.tapZones, tapModes, defaults.tapZones),
    edgeDimmer: flag('edgeDimmer'),
    haptics: flag('haptics'),
    volumeKeys: oneOf(value.volumeKeys, tapModes, defaults.volumeKeys),
    paper: {
      inferOutline: booleanOr(paper.inferOutline, defaults.paper.inferOutline),
      cleanCopy: booleanOr(paper.cleanCopy, defaults.paper.cleanCopy),
      quoteFormat: oneOf(paper.quoteFormat, ['plain', 'markdown'] as const, defaults.paper.quoteFormat),
      columnPaging: booleanOr(paper.columnPaging, defaults.paper.columnPaging),
    },
  };
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeReaderPreferences(raw: unknown): ReaderPreferences | undefined {
  if (!isObject(raw)) return undefined;
  const theme = raw.theme === 'light' || raw.theme === 'sepia' || raw.theme === 'dark' ? raw.theme : undefined;
  const viewMode = raw.viewMode === 'single' || raw.viewMode === 'double' ? raw.viewMode : undefined;
  const fitMode = raw.fitMode === 'manual' || raw.fitMode === 'fit-width' || raw.fitMode === 'fit-page' ? raw.fitMode : undefined;
  const rotation = raw.rotation === 0 || raw.rotation === 90 || raw.rotation === 180 || raw.rotation === 270 ? raw.rotation : undefined;
  const locale = raw.locale === 'auto' || raw.locale === 'zh-CN' || raw.locale === 'en' ? raw.locale : undefined;
  const darkPaperMode = isDarkPaperMode(raw.darkPaperMode) ? raw.darkPaperMode : undefined;
  const darkPdfInvert = typeof raw.darkPdfInvert === 'boolean' ? raw.darkPdfInvert : true;
  const ambience = sanitizeAmbience(raw.ambience);
  const toolbar = sanitizeToolbarPreferences(raw.toolbar);
  if (!theme || !viewMode || !fitMode || rotation === undefined) return undefined;
  return {
    ...learningPreferences(raw),
    ...libraryPreferences(raw.library, raw.indexFullText),
    theme,
    viewMode,
    ...(typeof raw.doublePageCover === 'boolean' ? { doublePageCover: raw.doublePageCover } : {}),
    fitMode,
    scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) && raw.scale > 0 ? raw.scale : 1,
    ...(typeof raw.zoomStepPercent === 'number' ? { zoomStepPercent: clampZoomStepPercent(raw.zoomStepPercent) } : {}),
    rotation,
    darkPdfInvert: darkPaperMode ? darkPaperMode === 'invert' : darkPdfInvert,
    ...(darkPaperMode ? { darkPaperMode } : {}),
    leftSidebarOpen: typeof raw.leftSidebarOpen === 'boolean' ? raw.leftSidebarOpen : true,
    rightInspectorOpen: typeof raw.rightInspectorOpen === 'boolean' ? raw.rightInspectorOpen : true,
    ...(typeof raw.leftSidebarWidth === 'number' ? { leftSidebarWidth: clampSidebarWidth('left', raw.leftSidebarWidth) } : {}),
    ...(typeof raw.rightInspectorWidth === 'number' ? { rightInspectorWidth: clampSidebarWidth('right', raw.rightInspectorWidth) } : {}),
    ...(isBufferBarMode(raw.bufferBar) ? { bufferBar: raw.bufferBar } : {}),
    ...(toolbar ? { toolbar } : {}),
    ...(locale ? { locale } : {}),
    ...(ambience ? { ambience } : {}),
    ...(raw.keepFigureColors === 'off' || raw.keepFigureColors === 'images' || raw.keepFigureColors === 'images-and-charts'
      ? { keepFigureColors: raw.keepFigureColors } : {}),
    ...(typeof raw.trimMargins === 'boolean' ? { trimMargins: raw.trimMargins } : {}),
  };
}
