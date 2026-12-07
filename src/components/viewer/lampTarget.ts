import type { NormalizedRect } from '../../types';
import type { LayoutLine, PageTextLayout } from '../../core/pdf/extractParagraphs';
import { isCaptionParagraph } from '../../core/pdf/pageFigures';
import type { ShapeDrawing } from '../../core/pdf/pageFigures';
import { isEquationNumber } from '../../core/text/cleanPdfText';

/** Follow-scroll waits this long after the last scroll event before choosing a new paragraph. */
export const LAMP_SETTLE_MS = 120;
/** Pages without a text layer get a horizontal band this tall (fraction of the pane height). */
export const LAMP_BAND_RATIO = 0.22;
/** Breathing room around the lit paragraph, in CSS pixels. */
export const LAMP_PADDING = 6;
/** Inactive panes and floating popovers scale the shade by these factors. */
export { INACTIVE_PANE_DIM_FACTOR } from '../../store/ambienceRuntime';
export const POPOVER_DIM_FACTOR = 0.4;

export interface LampBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function horizontalOverlap(a: NormalizedRect, b: NormalizedRect) {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
}

/** True when two paragraphs share a column: they overlap across most of the narrower one. */
export function sameColumn(a: NormalizedRect, b: NormalizedRect) {
  return horizontalOverlap(a, b) > 0.5 * Math.min(a.width, b.width);
}

function verticalDistance(rect: NormalizedRect, y: number) {
  if (y < rect.y) return rect.y - y;
  if (y > rect.y + rect.height) return y - (rect.y + rect.height);
  return 0;
}

function horizontalDistance(rect: NormalizedRect, x: number) {
  if (x < rect.x) return rect.x - x;
  if (x > rect.x + rect.width) return x - (rect.x + rect.width);
  return 0;
}

function sameRect(a: NormalizedRect, b: NormalizedRect) {
  return Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4
    && Math.abs(a.width - b.width) < 1e-4 && Math.abs(a.height - b.height) < 1e-4;
}

/** Small hysteresis slack so grazing whitespace right outside a lit block does not bounce the lamp away. */
const POINTER_HOLD_SLACK = 0.018;
/** Tie-break hysteresis for the currently lit block across wide gaps so midpoint jitter never oscillates. */
const POINTER_CURRENT_BONUS = 0.012;

/**
 * Picks the paragraph or figure the lamp should light. `y` (and `x`, for the pointer) are fractions of the displayed
 * page. In pointer mode, direct hits win (keeping `current` on overlap to prevent flicker); in whitespace, the lamp
 * holds `current` within a small slack and otherwise chooses the nearest block in 2D instead of snapping back to the
 * left column. In scroll mode, blocks at the reading line win, sticking to the active column.
 */
export function pickLampParagraph(
  paragraphs: readonly NormalizedRect[],
  y: number,
  { x, column, current }: { x?: number; column?: NormalizedRect; current?: NormalizedRect } = {},
): NormalizedRect | undefined {
  if (!paragraphs.length) return undefined;
  if (x !== undefined) {
    const hits = paragraphs.filter((rect) => verticalDistance(rect, y) === 0 && horizontalDistance(rect, x) === 0);
    if (hits.length) {
      if (current) {
        const held = hits.find((rect) => sameRect(rect, current));
        if (held) return held;
      }
      return hits.reduce((smallest, rect) => (rect.width * rect.height < smallest.width * smallest.height ? rect : smallest));
    }
    if (current) {
      const held = paragraphs.find((rect) => sameRect(rect, current));
      if (held && verticalDistance(held, y) <= POINTER_HOLD_SLACK && horizontalDistance(held, x) <= POINTER_HOLD_SLACK) {
        return held;
      }
    }
    let best: NormalizedRect | undefined;
    let bestScore = Infinity;
    for (const rect of paragraphs) {
      const vd = verticalDistance(rect, y);
      const hd = horizontalDistance(rect, x);
      // Weight horizontal distance higher so a cursor in a column gutter or right margin stays on its own column.
      const columnBonus = column && sameColumn(rect, column) ? -0.005 : 0;
      const currentBonus = current && sameRect(rect, current) ? -POINTER_CURRENT_BONUS : 0;
      const score = vd + hd * 1.5 + columnBonus + currentBonus;
      if (score < bestScore) {
        best = rect;
        bestScore = score;
      }
    }
    return best;
  }
  const atLine = paragraphs.filter((rect) => verticalDistance(rect, y) === 0);
  if (current && atLine.length > 1) {
    const held = atLine.find((rect) => sameRect(rect, current));
    if (held) return held;
  }
  const pool = atLine.length ? atLine : paragraphs;
  const preferred = column ? pool.filter((rect) => sameColumn(rect, column)) : [];
  let best: NormalizedRect | undefined;
  let bestDistance = Infinity;
  for (const rect of preferred.length ? preferred : pool) {
    const distance = verticalDistance(rect, y);
    if (distance < bestDistance) {
      best = rect;
      bestDistance = distance;
    }
  }
  return best;
}

/** A text paragraph mostly inside a figure is one of its labels; the figure is lit as a whole instead. */
export const FIGURE_LABEL_OVERLAP = 0.6;

const right = (rect: NormalizedRect) => rect.x + rect.width;
const bottom = (rect: NormalizedRect) => rect.y + rect.height;
const centerY = (rect: NormalizedRect) => rect.y + rect.height / 2;
const verticalOverlap = (a: NormalizedRect, b: NormalizedRect) => Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y);

function covers(outer: NormalizedRect, inner: NormalizedRect) {
  return Math.max(0, horizontalOverlap(outer, inner)) * Math.max(0, verticalOverlap(outer, inner))
    >= FIGURE_LABEL_OVERLAP * inner.width * inner.height;
}

function coversDrawing(figure: NormalizedRect, drawing: NormalizedRect) {
  // Stroked paths may have zero width or height in the operator list.
  return drawing.width > 0 && drawing.height > 0 ? covers(figure, drawing)
    : horizontalOverlap(figure, drawing) >= FIGURE_LABEL_OVERLAP * drawing.width
      && verticalOverlap(figure, drawing) >= FIGURE_LABEL_OVERLAP * drawing.height;
}

function union(a: NormalizedRect, b: NormalizedRect): NormalizedRect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(right(a), right(b)) - x, height: Math.max(bottom(a), bottom(b)) - y };
}

type ColumnGutter = NonNullable<PageTextLayout['columnGutters']>[number];

export interface LampBlockContext {
  visualLines?: readonly LayoutLine[];
  shapes?: readonly ShapeDrawing[];
  lineHeight?: number;
  columnGutters?: readonly ColumnGutter[];
}

function sameScope(a: NormalizedRect, b: NormalizedRect, gutters: readonly ColumnGutter[]) {
  const side = (rect: NormalizedRect, gutter: ColumnGutter) => {
    if (rect.x < gutter.left && right(rect) > gutter.right) return 0;
    return rect.x + rect.width / 2 < (gutter.left + gutter.right) / 2 ? -1 : 1;
  };
  return !gutters.some((gutter) => Math.min(a.y, b.y) < gutter.bottom
    && Math.max(bottom(a), bottom(b)) > gutter.top && side(a, gutter) !== side(b, gutter));
}

function sameVisualRow(a: LayoutLine, b: LayoutLine) {
  return verticalOverlap(a.rect, b.rect) >= .45 * Math.min(a.rect.height, b.rect.height)
    || Math.abs(centerY(a.rect) - centerY(b.rect)) <= .65 * Math.max(a.fontHeight, b.fontHeight);
}

function visualRows(lines: readonly LayoutLine[], gutters: readonly ColumnGutter[] = []) {
  const rows: LayoutLine[][] = [];
  for (const line of [...lines].sort((a, b) => centerY(a.rect) - centerY(b.rect) || a.rect.x - b.rect.x)) {
    const row = rows.findLast((row) => row.some((cell) => sameVisualRow(cell, line))
      && row.every((cell) => sameScope(cell.rect, line.rect, gutters)));
    if (row) row.push(line);
    else rows.push([line]);
  }
  return rows;
}

const rowRect = (lines: readonly LayoutLine[]) => lines.map(({ rect }) => rect).reduce(union);
const tableCaption = /^\s*(?:table(?=\b|\d)|tab\.|表)/i;
const algorithmCaption = /^\s*(?:algorithm(?=\b|\d)|alg\.|算法)/i;
const isRuledCaption = (text: string) => tableCaption.test(text) || algorithmCaption.test(text);
const isCaption = (text: string) => isRuledCaption(text) || isCaptionParagraph(text);
const algorithmLine = /^\s*(?:\d+\s*[:.]?\s+(?=\S)|(?:Input|Output|Require|Ensure)\s*:)/i;
const isNumberedStep = (row: LayoutLine[]) => algorithmLine.test([...row].sort((a, b) => a.rect.x - b.rect.x)
  .map(({ text }) => text).join(' '));
const separateCells = (row: LayoutLine[]) => {
  const cells = [...row].sort((a, b) => a.rect.x - b.rect.x);
  return cells.some((cell, index) => index > 0 && cell.rect.x > right(cells[index - 1].rect));
};

const betweenRules = (rect: NormalizedRect, upper: NormalizedRect, lower: NormalizedRect) =>
  rect.y > upper.y && bottom(rect) <= lower.y && horizontalOverlap(rect, lower) > 0;

const inAlgorithmTitleBand = ({ text, rect }: LayoutLine, top: NormalizedRect, underline: NormalizedRect) =>
  algorithmCaption.test(text) && underline.y - top.y <= .08 && betweenRules(rect, top, underline);

function ruledBlocks(
  lines: readonly LayoutLine[], shapes: readonly NormalizedRect[], figures: readonly NormalizedRect[],
  gutters: readonly ColumnGutter[], consumed: Set<LayoutLine>,
) {
  const groups: NormalizedRect[][] = [];
  const captions = lines.filter(({ text }) => isRuledCaption(text));
  const horizontalRules = shapes.filter(({ width, height, y }) => width > 0 && height <= .009 && y >= .04 && y <= .96);
  const rules = horizontalRules.filter(({ width }) => width >= .18).sort((a, b) => centerY(a) - centerY(b));
  for (const rule of rules) {
    const group = groups.findLast((group) => centerY(rule) - centerY(group[0]) <= .72
      && horizontalOverlap(rule, group[0]) >= .75 * Math.min(rule.width, group[0].width));
    if (!group) {
      groups.push([rule]);
      continue;
    }
    const previous = group.at(-1)!;
    const separators = captions.filter(({ rect }) => betweenRules(rect, previous, rule));
    const titleBand = separators.every((caption) => inAlgorithmTitleBand(caption, previous, rule));
    if (!separators.length || (group.length === 1 && titleBand)) {
      group.push(rule);
      continue;
    }
    // A new top rule can follow the previous box across an empty gap before its title appears.
    const earlier = group.at(-2);
    const startsAlgorithm = titleBand && group.length >= 3 && earlier && previous.y - bottom(earlier) > .009
      && !lines.some(({ rect }) => centerY(rect) > centerY(earlier) && centerY(rect) < centerY(previous)
        && horizontalOverlap(rect, previous) >= .75 * rect.width);
    groups.push(startsAlgorithm ? [group.pop()!, rule] : [rule]);
  }
  const usedRules = new Set<NormalizedRect>();
  const blocks: NormalizedRect[] = [];
  for (const group of groups) {
    if (group.length < 2) continue;
    const tableWidth = Math.max(...group.map((rule) => rule.width));
    const spanning = group.filter((rule) => rule.width >= tableWidth * .85);
    const fullRules = spanning.length >= 2 ? spanning : group;
    const bounds = fullRules.reduce(union);
    const top = centerY(fullRules[0]), end = centerY(fullRules.at(-1)!);
    if (end <= top || figures.some((figure) => covers(figure, bounds))) continue;
    const tableLines = lines.filter((line) => {
      const { rect } = line;
      return !consumed.has(line) && centerY(rect) > top && centerY(rect) < end
        && (!isCaption(line.text) || inAlgorithmTitleBand(line, group[0], group[1]))
        && horizontalOverlap(rect, bounds) >= .75 * rect.width
        && !gutters.some((gutter) => bounds.y < gutter.bottom && bottom(bounds) > gutter.top
          && ((right(bounds) <= gutter.left + 1e-6 && right(rect) > gutter.left + 1e-6)
            || (bounds.x >= gutter.right - 1e-6 && rect.x < gutter.right - 1e-6)));
    });
    if (!tableLines.length) continue;
    const hasCaption = captions.some(({ rect }) => verticalOverlap(rect, bounds) >= -.06
      && Math.min(bottom(rect) - top, end - rect.y) <= .009
      && horizontalOverlap(rect, bounds) >= .25 * Math.min(rect.width, bounds.width));
    if (!hasCaption && !tableLines.some(({ text }) => algorithmCaption.test(text))) {
      const rows = visualRows(tableLines);
      if (rows.filter(separateCells).length < 2 && rows.filter(isNumberedStep).length < 2) continue;
    }
    group.forEach((rule) => usedRules.add(rule));
    // Short sub-rules between the outer rules can be too narrow to seed a table group.
    for (const rule of horizontalRules) {
      if (rule.width < .18 && centerY(rule) > top && centerY(rule) < end
        && horizontalOverlap(rule, bounds) >= .75 * rule.width) usedRules.add(rule);
    }
    tableLines.forEach((line) => consumed.add(line));
    blocks.push(union(bounds, rowRect(tableLines)));
  }
  return { blocks, usedRules };
}

function unruledRows(
  lines: readonly LayoutLine[], gutters: readonly ColumnGutter[], pitch: number, consumed: Set<LayoutLine>,
) {
  const blocks: NormalizedRect[] = [];
  const captions = lines.filter(({ text }) => tableCaption.test(text));
  for (const { rect: caption } of captions) {
    const rows = visualRows(lines.filter((line) => !consumed.has(line) && !isCaption(line.text)
      && sameScope(line.rect, caption, gutters)), gutters)
      .map((lines) => ({
        lines, rect: rowRect(lines), multiCell: separateCells(lines), fontHeight: Math.max(...lines.map(({ fontHeight }) => fontHeight)),
      }));
    for (const direction of [1, -1]) {
      const adjacent = rows.filter(({ rect }) => direction > 0 ? rect.y >= bottom(caption) : bottom(rect) <= caption.y);
      const continuations = new Set<LayoutLine[]>();
      let opening: LayoutLine[] | undefined;
      // A sparse line aligned to the preceding cells can extend the table past its last multi-cell row.
      for (const [index, row] of adjacent.entries()) {
        const prior = adjacent[index - 1];
        const cells = opening;
        if (cells && prior && !row.multiCell && sameScope(row.rect, prior.rect, gutters)
          && row.lines.every(({ rect }) => cells.some((cell) => horizontalOverlap(rect, cell.rect) >= -.015))
          && row.rect.y - bottom(prior.rect) <= Math.max(row.fontHeight * .9, prior.fontHeight * .9, pitch * .75)) {
          continuations.add(row.lines);
        } else {
          opening = row.multiCell ? row.lines : undefined;
        }
      }
      if (direction < 0) adjacent.reverse();
      const tableLines: LayoutLine[] = [];
      let alignedRows = 0;
      let previous = caption;
      let columns: LayoutLine[] | undefined;
      for (const row of adjacent) {
        const maxGap = tableLines.length ? Math.min(.04, Math.max(pitch, row.fontHeight) * 1.7) : .04;
        if (!sameScope(row.rect, previous, gutters) || verticalOverlap(row.rect, previous) < -maxGap) break;
        if (row.lines.some(({ rect, text }) => rect.width > .24 || text.trim().length > 32)) break;
        if (!continuations.has(row.lines)) {
          if (horizontalOverlap(row.rect, caption) <= 0 || !row.multiCell) break;
          if (columns && columns.filter(({ rect }) => row.lines.some(({ rect: cell }) =>
            Math.min(Math.abs(rect.x - cell.x), Math.abs(right(rect) - right(cell))) <= .018)).length < 2) break;
          columns = row.lines;
          alignedRows++;
        }
        tableLines.push(...row.lines);
        previous = row.rect;
      }
      if (alignedRows < 2) continue;
      tableLines.forEach((line) => consumed.add(line));
      blocks.push(rowRect(tableLines));
    }
  }
  return blocks;
}

const formulaOperator = /[=≈≤≥≠≡∝→↔↦∑∫∂∇√]/u;
const functionCall = /[A-Za-z]{2,}\s*\([^)]*\)/u;
const formulaSyntax = /[_^+−*/×÷\[\]{}-]/u;
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

function looksFormulaLine({ text, mathLike }: LayoutLine) {
  if (!formulaOperator.test(text) && !(functionCall.test(text) && (mathLike || formulaSyntax.test(text)))) return false;
  return (text.match(/\b[a-z]{3,}\b/g)?.length ?? 0) < 6 && !/[a-z]{3,}[.!?]\s*$/u.test(text)
    && (text.match(cjk)?.length ?? 0) < 6;
}

const proseLike = (line: LayoutLine) => !line.noise && !looksFormulaLine(line)
  && ((line.text.match(/\p{L}{2,}/gu)?.length ?? 0) >= 3 || (line.text.match(cjk)?.length ?? 0) >= 6);

function protectedProse(
  lines: readonly LayoutLine[], paragraphs: readonly NormalizedRect[], pitch: number, gutters: readonly ColumnGutter[],
) {
  const protectedLines = new Set<LayoutLine>();
  for (const paragraph of paragraphs) {
    const members = lines.filter((line) => covers(paragraph, line.rect) && sameScope(paragraph, line.rect, gutters));
    const regular = members.filter(proseLike);
    if (!regular.some((line) => regular.some((other) => !sameVisualRow(line, other)))) continue;
    const margin = Math.min(...regular.map(({ rect }) => rect.x));
    for (const line of members) {
      if (!looksFormulaLine(line) && line.rect.x - margin <= line.fontHeight * 1.8 && regular.some((other) => other !== line
        && verticalOverlap(line.rect, other.rect) >= -Math.max(pitch, line.fontHeight, other.fontHeight) * 1.4)) {
        protectedLines.add(line);
      }
    }
  }
  return protectedLines;
}

function displayMath(
  lines: readonly LayoutLine[], vectors: readonly NormalizedRect[], paragraphs: readonly NormalizedRect[],
  tableRows: readonly NormalizedRect[], gutters: readonly ColumnGutter[], pitch: number, consumed: Set<LayoutLine>,
) {
  const remaining = lines.filter((line) => !consumed.has(line) && !isCaption(line.text));
  const prose = protectedProse(remaining, paragraphs, pitch, gutters);
  const candidates = remaining.filter((line) => !prose.has(line));
  const bars = vectors.filter(({ width, height }) => width >= .01 && width <= .35 && height <= .012);
  const blocks: { rect: NormalizedRect; font: number }[] = [];
  const add = (members: readonly LayoutLine[], bar?: NormalizedRect) => {
    const rect = rowRect(members);
    blocks.push({ rect: bar ? union(rect, bar) : rect, font: Math.max(...members.map(({ fontHeight }) => fontHeight)) });
    members.forEach((line) => consumed.add(line));
  };
  const tag = ({ text }: LayoutLine) => isEquationNumber(text);
  const toRight = (line: LayoutLine, rect: NormalizedRect) => line.rect.x >= right(rect) - 1e-6;
  const mathCompanion = (line: LayoutLine, anchors: readonly LayoutLine[]) => !proseLike(line)
    || anchors.some((anchor) => horizontalOverlap(anchor.rect, line.rect) >= -Math.max(anchor.fontHeight, line.fontHeight) * 5);

  // A bar can join rows whose glyphs never overlap vertically.
  for (const bar of bars) {
    const nearby = candidates.filter((line) => {
      const overlap = horizontalOverlap(line.rect, bar);
      return !consumed.has(line) && !tag(line) && overlap > 0
        && (!proseLike(line) || overlap >= .75 * line.rect.width)
        && verticalOverlap(line.rect, bar) >= -.018 && sameScope(line.rect, bar, gutters);
    });
    const above = nearby.filter(({ rect, fontHeight }) => centerY(rect) < centerY(bar)
      && bottom(rect) - bottom(bar) <= fontHeight * .3)
      .sort((a, b) => bottom(b.rect) - bottom(a.rect))[0];
    const below = above && nearby.filter(({ rect, fontHeight }) => centerY(rect) > centerY(bar)
      && bar.y - rect.y <= fontHeight * .3 && horizontalOverlap(rect, above.rect) > 0)
      .sort((a, b) => a.rect.y - b.rect.y)[0];
    if (!above || !below) continue;
    const fraction = union(union(above.rect, below.rect), bar);
    const aligned = candidates.filter((line) => line !== above && line !== below
      && !consumed.has(line) && sameScope(line.rect, fraction, gutters)
      && (tag(line)
        ? toRight(line, fraction) && verticalOverlap(line.rect, fraction) >= -.006
        : mathCompanion(line, [above, below]) && verticalOverlap(line.rect, fraction) >= -line.fontHeight * .25));
    add([above, below, ...aligned], bar);
  }

  for (const row of visualRows(candidates.filter((line) => !consumed.has(line)), gutters)) {
    const fragments = row.filter((line) => !tag(line));
    const tags = row.filter(tag);
    const anchors = fragments.filter((line) => looksFormulaLine(line) || (line.mathLike && !proseLike(line)) || bars.some((bar) =>
      horizontalOverlap(bar, line.rect) >= -.012 && verticalOverlap(bar, line.rect) >= -.012
        && sameScope(bar, line.rect, gutters)));
    const members = fragments.filter((line) => mathCompanion(line, anchors));
    if (!anchors.length && tags.length && !members.length && fragments.length === 1) members.push(fragments[0]);
    if (!members.length) continue;
    const rect = rowRect(members);
    const trailing = tags.filter((line) => toRight(line, rect));
    if (anchors.length || trailing.length) add([...members, ...trailing]);
  }

  const separators = [...tableRows, ...lines.filter((line) => !consumed.has(line) && !line.noise).map(({ rect }) => rect)];
  separators.push(...paragraphs.filter((rect) => !lines.some((line) => covers(rect, line.rect))));
  const merged: typeof blocks = [];
  for (const block of blocks.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)) {
    const previous = merged.findLast(({ rect }) => sameScope(rect, block.rect, gutters));
    if (previous && block.rect.y - bottom(previous.rect) <= Math.max(pitch * 1.4, previous.font * 1.9, block.font * 1.9)
      && !separators.some((rect) => centerY(rect) > bottom(previous.rect) && centerY(rect) < block.rect.y
        && sameScope(rect, union(previous.rect, block.rect), gutters))) {
      previous.rect = union(previous.rect, block.rect);
      previous.font = Math.max(previous.font, block.font);
    } else merged.push(block);
  }
  return merged.map(({ rect, font }) => {
    const slack = Math.max(.006, font * .5);
    let box = rect;
    let pending = vectors.filter((vector) => sameScope(rect, vector, gutters));
    // An adjacent delimiter can connect an overline to the rest of the fraction.
    while (pending.length) {
      const remaining = pending.filter((vector) => {
        if (horizontalOverlap(box, vector) < -slack || verticalOverlap(box, vector) < -slack) return true;
        box = union(box, vector);
        return false;
      });
      if (remaining.length === pending.length) break;
      pending = remaining;
    }
    return box;
  });
}

function remainingText(
  paragraphs: readonly NormalizedRect[], lines: readonly LayoutLine[], consumed: ReadonlySet<LayoutLine>,
  assembled: readonly NormalizedRect[], gutters: readonly ColumnGutter[], label: (rect: NormalizedRect) => boolean,
) {
  const blocks: { rect: NormalizedRect; caption: boolean }[] = [];
  const add = (rect: NormalizedRect, caption: boolean) => {
    if (caption || !label(rect)) blocks.push({ rect, caption });
  };
  const owned = new Set<LayoutLine>();
  for (const rect of paragraphs) {
    const members = lines.filter((line) => covers(rect, line.rect))
      .sort((a, b) => a.baseline - b.baseline || a.rect.x - b.rect.x);
    members.forEach((line) => owned.add(line));
    if (!members.length && assembled.some((block) => covers(block, rect))) continue;
    if (!members.some((line) => consumed.has(line)) && (!members.some((line) => isCaption(line.text))
      || isCaption(members[0].text))) {
      add(rect, Boolean(members[0] && isCaption(members[0].text)));
      continue;
    }
    let fragment: { rect: NormalizedRect; caption: boolean } | undefined;
    for (const line of members) {
      if (line.noise && !consumed.has(line)) continue;
      if (consumed.has(line) || isCaption(line.text)) {
        if (fragment) add(fragment.rect, fragment.caption);
        fragment = consumed.has(line) ? undefined : { rect: line.rect, caption: true };
      } else if (fragment) fragment.rect = union(fragment.rect, line.rect);
      else fragment = { rect: line.rect, caption: false };
    }
    if (fragment) add(fragment.rect, fragment.caption);
  }
  for (const line of lines) {
    if (!line.noise && !owned.has(line) && !consumed.has(line)) add(line.rect, isCaption(line.text));
  }
  const merged: typeof blocks = [];
  for (const block of blocks) {
    if (!block.caption) {
      for (let i = 0; i < merged.length;) {
        const other = merged[i];
        if (!other.caption && sameScope(block.rect, other.rect, gutters)
          && verticalOverlap(block.rect, other.rect) >= .55 * Math.min(block.rect.height, other.rect.height)
          && horizontalOverlap(block.rect, other.rect) >= -.035) {
          block.rect = union(block.rect, other.rect);
          merged.splice(i, 1);
          i = 0;
        } else i++;
      }
    }
    merged.push(block);
  }
  return merged.map(({ rect }) => rect);
}

/**
 * Text paragraphs and raster or vector figures share one list for `pickLampParagraph`. Axis labels and legends
 * inside a figure are folded into it. Adjacent captions keep their own blocks.
 */
export function lampBlocks(
  paragraphs: readonly NormalizedRect[], figures: readonly NormalizedRect[] = [], context?: LampBlockContext,
): NormalizedRect[] {
  const label = (rect: NormalizedRect) => figures.some((figure) => covers(figure, rect));
  if (!context?.visualLines) return [...paragraphs.filter((rect) => !label(rect)), ...figures];
  const { columnGutters: gutters = [], lineHeight: pitch = 0 } = context;
  const lines = context.visualLines.filter(({ rect }) => rect.width > 0 && rect.height > 0);
  const available = lines.filter(({ rect, text }) => !label(rect) || isCaption(text));
  const shapes = (context.shapes ?? []).map(({ rect }) => rect);
  const consumed = new Set<LayoutLine>();
  const { blocks: ruled, usedRules } = ruledBlocks(available, shapes, figures, gutters, consumed);
  const tables = [...ruled, ...unruledRows(available, gutters, pitch, consumed)];
  const vectors = shapes.filter((rect) => rect.width <= .45 && rect.height <= .15
    && !usedRules.has(rect) && !figures.some((figure) => coversDrawing(figure, rect)));
  const equations = displayMath(available, vectors, paragraphs, tables, gutters, pitch, consumed);
  const assembled = [...tables, ...equations];
  const text = remainingText(paragraphs, lines, consumed, assembled, gutters, label);
  return [...text, ...assembled].sort((a, b) => a.y - b.y || a.x - b.x).concat(figures);
}

/** The lit box in page-stack pixels for a paragraph on a page box (both relative to the same origin). */
export function paragraphBox(page: LampBox, rect: NormalizedRect, padding = LAMP_PADDING): LampBox {
  return {
    left: page.left + rect.x * page.width - padding,
    top: page.top + rect.y * page.height - padding,
    width: rect.width * page.width + 2 * padding,
    height: rect.height * page.height + 2 * padding,
  };
}

/** The fallback band for scanned pages, centred on `lineY` across the page width. */
export function bandBox(page: LampBox, lineY: number, paneHeight: number): LampBox {
  const height = paneHeight * LAMP_BAND_RATIO;
  return { left: page.left, top: lineY - height / 2, width: page.width, height };
}

/** Ruler height: the page's median line pitch times `lines`, or 1.6em at the page scale when unknown. */
export function rulerHeight(linePitchPx: number | undefined, lines: number, scale: number): number {
  const line = linePitchPx && linePitchPx > 0 ? linePitchPx : 1.6 * 16 * scale;
  return line * lines;
}
