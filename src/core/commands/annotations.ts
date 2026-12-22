import emptyPass from '../../components/ornaments/art/empty-second-pass.svg?raw';
import { endPass, getPass, setPassColors, showPassEmpty, startPass } from '../../store/passView';
import type { AnnotationColor } from '../../types';
import { getActiveReader } from '../../utils/readerDom';
import { annotationColorOptions } from '../pdf/annotationStyles';
import { loadPassColumns, planAnnotationPass as plan } from '../pdf/passPlan';
import { colorMeaningsStorage } from '../storage/colorMeanings';
import { annotationStorage } from '../storage/db';
import { placeholderPane } from './placeholders';
import { CommandError } from './types';
import type { Command } from './types';

/** `get_color_meanings` · the reader's names by colour; an empty record when there are none. */
export const getColorMeanings: Command = {
  run: async () => (await colorMeaningsStorage.read())?.meanings ?? {},
};

function colorsIn(args: unknown): AnnotationColor[] | undefined {
  const { colors } = (args ?? {}) as { colors?: unknown };
  if (!Array.isArray(colors)) return;
  const known = annotationColorOptions.filter((color) => colors.includes(color));
  return known.length && known.length < annotationColorOptions.length ? known : undefined;
}

/** `plan_annotation_pass` · `{ colors? }` → the document's marks as stops, in reading order. */
export const planAnnotationPass: Command = {
  async run(args, ctx) {
    const pane = placeholderPane(ctx);
    if (!pane?.source) throw new CommandError('no-document', 'no open document');
    const { doc, docInstance } = pane.source;
    const annotations = await annotationStorage.list(pane.documentId);
    const colors = colorsIn(args);
    const columns = new Map<number, Awaited<ReturnType<typeof loadPassColumns>>>();
    for (const { pageNumber } of annotations) {
      if (ctx.signal?.aborted) throw new CommandError('aborted', 'aborted');
      // One mark on a page has no order to find.
      if (columns.has(pageNumber) || annotations.filter((note) => note.pageNumber === pageNumber).length < 2) continue;
      columns.set(pageNumber, await loadPassColumns(doc, docInstance, pageNumber));
    }
    return plan({ annotations, colors, columnsOf: (page) => columns.get(page) });
  },
};

/** Open documents that have shown the drawing. */
const explained = new WeakSet<object>();
let starting: symbol | undefined;

/** `start_second_pass` · `{ colors?, toggle? }`. A document without marks says so, and stays as it is. */
export const startSecondPass: Command = {
  async run(args, ctx) {
    const { toggle } = (args ?? {}) as { toggle?: boolean };
    const pane = placeholderPane(ctx);
    const paneId = ctx.paneId ?? getActiveReader()?.dataset.windowId;
    if (!pane || !paneId) throw new CommandError('no-document', 'no open document');
    if (toggle && (starting || getPass()?.paneId === paneId)) {
      starting = undefined;
      endPass();
      return;
    }
    const own = starting = Symbol('pass');
    const annotations = await annotationStorage.list(pane.documentId);
    // Pressed again, or the document closed, while the marks were read.
    if (starting !== own) return;
    starting = undefined;
    if (!placeholderPane(ctx)) return;
    if (!annotations.length) {
      // The chip's and the drawing's styles first, so neither changes size on screen.
      await import('../../components/viewer/pass/pass.css');
      showPassEmpty(paneId);
      if (pane.source && !explained.has(pane.source.doc)) {
        explained.add(pane.source.doc);
        pane.history?.showToast({ key: 'aids.preview.secondPass', art: { svg: emptyPass, name: 'empty-second-pass' } });
      }
      return;
    }
    const colors = colorsIn(args);
    if (colors) setPassColors(pane.documentId, colors);
    startPass(paneId, pane.documentId);
  },
};
