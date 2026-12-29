import { readPlate, withPositions } from '../core/plates/schema';
import { mapPlateFences, replacePlate } from '../core/sheet/fences';
import { setAside } from '../core/notebook/layout';
import { book, hideSheet } from '../core/notebook/storage';
import { revise, visible, type Block } from '../core/notebook/model';
import type { Source } from '../core/assistant/document';
import { sheetText, type SheetSink } from '../core/assistant/sheetPrompt';
import { applySheet, shareable, withoutHalfFigure, type HeldChange, type ReplyContent } from '../core/sheet/apply';
import { bindCites, citePages, toAnchor, withoutOpenCite } from '../core/sheet/cites';
import { isFull, sourceText, written, type Sheet, type SheetBlock } from '../core/sheet/model';
import type { SheetOp } from '../core/sheet/stream';
import { keepBlock, keepSheet } from '../core/sheet/keep';
import { loadSheets, mergeSheets, newSheet, recentSheets, removeSheet, saveSheet } from '../core/sheet/storage';
import { subscribeDocumentRemoved } from '../core/storage/db';
import { createId } from '../utils/id';
import { createExternalState } from './externalState';

/** Only a self-contained drawing replaces a text field or stands alone on a proof. */
export function singlePlate(text: string) {
  if (!text.includes('plate')) return;
  let source: string | undefined;
  const rest = mapPlateFences(text, (whole, _open, body, close) => {
    if (!close || source !== undefined) return whole;
    source = body.trim();
    return '';
  });
  if (!rest.trim()) return source;
}

/** A replacement can omit the reader's positions. Keep those whose controls survived. */
function revisedText(text: string, previous: SheetBlock) {
  const before = singlePlate(previous.text), after = singlePlate(text);
  if (!before || !after || !before.includes('"at"')) return text;
  const old = readPlate(before).plate, next = readPlate(after).plate;
  if (old?.type !== 'function' || next?.type !== 'function') return text;
  const positions = Object.fromEntries(next.params.map(p => {
    const prior = old.params.find(q => q.id === p.id && q.at !== q.value);
    return [p.id, prior ? Math.max(p.min, Math.min(p.max, prior.at)) : p.at];
  }));
  return replacePlate(text, 0, withPositions(after, positions));
}

interface Step { items: SheetBlock[]; title: string }

const UNDO_LIMIT = 60;
/** Typing in one place within this long is one step to undo. */
const TYPING_PAUSE = 1000;

/** How a reply ended. After `paused` the reader has something to confirm, and the request may go on. */
export type SheetEnd = 'done' | 'paused' | 'stopped' | 'tooLong' | 'failed';

export interface Writing {
  phase: 'starting' | 'writing' | 'lookup';
  /** The block being written, which the pen is under. */
  at?: string;
  /** What this reply wrote. It dims while more is looked up. */
  mine: ReadonlySet<string>;
  stop: () => void;
}

export interface ReplyOptions {
  messageId: string;
  /** The attempt or the paused request whose place this reply takes. */
  instead?: string;
  conversationId?: string;
  /** The paper's file name, for its citations. */
  name: string;
  question: string;
  ask?: SheetSink['ask'];
  /** The one block the reader is revising. Nothing else on the sheet changes, and it goes out whatever the cutoff. */
  only?: string;
  /** Blocks from before this moment stay on the device. */
  cutoff: number;
  stop: () => void;
  /** The first words for a sheet have arrived. */
  onStart: (sheetId: string) => void;
}

interface State {
  sheet?: Sheet;
  /** The paper's other sheets, for their slips in the chat. */
  others: Sheet[];
  focusId?: string;
  writing?: Writing;
  /** Why the writing stopped. After a restart only `unfinished` is known. */
  cut?: 'tooLong' | 'full' | 'failed';
  /** Changes a reply wants to make to the reader's own words. Each waits under its block as a proof sheet. */
  held: HeldChange[];
  /** The sheet's clock after a reply changed what was there. While nothing else has changed, one press takes it back. */
  revised?: number;
  /** The notebook page this sheet has become. It is shown until the reader leaves it, and can't be written on. */
  kept?: string;
  keeping?: boolean;
  /** Recent study sheets are shown in the sheet's place. */
  listing?: boolean;
  /** What the reader pressed on the sheet. The chat asks it, so they see what is sent. */
  asked?: 'make' | 'continue' | 'retry';
}

/** One paper's study sheet while the app is open: the sheet, the focus request and its own undo. */
function createSheetSession(documentId: string) {
  const { subscribe, getSnapshot, patch } = createExternalState<State>({ others: [], held: [] });
  let undone: Step[] = [];
  let done: Step[] = [];
  let typing = { at: '', time: 0 };
  let keeping: Promise<unknown> | undefined;
  let reply: { end: (how: SheetEnd) => void; tuned: (block: SheetBlock, text: string) => void } | undefined;
  /** The last reply that wrote, and the sheet it found. Another attempt starts from there if nothing has changed since. */
  let last: { messageId: string; sheetId: string; before: Step; stamp: number } | undefined;

  function put(items: SheetBlock[], title: string, flags?: Partial<Sheet>) {
    const sheet = { ...revise(getSnapshot().sheet!, items, title), ...flags };
    patch({ sheet });
    saveSheet(sheet);
    return sheet;
  }

  /** Puts another sheet in front. The one there joins the paper's other sheets. */
  function lay(next: Sheet) {
    const { sheet, others, kept } = getSnapshot();
    const rest = others.filter(item => item.id !== next.id);
    if (sheet && !kept && written(sheet)) {
      const closed: Sheet = { ...sheet, state: 'closed' };
      rest.unshift(closed);
      saveSheet(closed);
    }
    done = undone = [];
    patch({ sheet: { ...next, state: 'open', usedAt: Date.now() }, others: rest, cut: undefined, held: [], revised: undefined, kept: undefined });
  }

  /** The sheet the reader has at hand, if any: written, not closed and not kept. */
  function current() {
    const { sheet, kept } = getSnapshot();
    if (sheet && !kept && written(sheet) && sheet.state !== 'closed') return sheet;
  }

  function mark(state: Sheet['state']) {
    const sheet: Sheet = { ...getSnapshot().sheet!, state, usedAt: Date.now() };
    patch({ sheet });
    saveSheet(sheet);
  }

  /** `past` when the reader has closed or kept the sheet in front. The reply neither sees nor touches it. */
  function start({ messageId, instead, conversationId, name, question, ask, only, cutoff, stop, onStart }: ReplyOptions, past: boolean) {
    const sentAt = Date.now();
    const now = getSnapshot().sheet!;
    const redo = last?.messageId === instead && last?.sheetId === now.id && last.stamp === now.updatedAt ? last : undefined;
    const before: Step = redo?.before ?? (past ? { items: [], title: '' } : { items: visible(now), title: now.title });
    const continuing = ask === 'continue';
    let base = before.items;
    // The model never sees storage ids.
    const shared = new Set(shareable({ blocks: base }, cutoff));
    const going = base.filter(b => shared.has(b) || b.id === only);
    const ids = new Map(going.map((b, i) => ['b' + (i + 1), b.id]));
    const open = sheetText({ title: redo || now.titleAt > cutoff ? before.title : '', blocks: going, unfinished: now.unfinished && !redo && !past },
      question, going.length < base.length, only);
    const named = [...ids].find(([, id]) => id === only)?.[0];
    let sheetId = now.id;
    /** What the reply has made of the sheet so far. */
    let from = visible(now);
    let made: string[] = [];
    let held = new Map<string, HeldChange>();
    let wrote = false;
    let ended = false;
    let latest: { ops: SheetOp[]; sources: readonly Source[] } | undefined;
    let frame: number | undefined;
    let drawn = 0;
    let filled = false;

    /** True for a new sheet, false for the open one, undefined until the reply shows which. */
    function isNew(ops: SheetOp[]) {
      if (past) return true;
      if (ops[0].op !== 'open' || !ops[0].title || continuing || only || (!base.length && !before.title)) return false;
      const next = ops.find(op => op.op !== 'open');
      return next && next.op === 'add' && !next.after;
    }

    function first(fresh: boolean) {
      if (fresh) {
        if (redo) put(before.items, before.title);
        lay(newSheet(documentId));
        sheetId = getSnapshot().sheet!.id;
        base = from = [];
        ids.clear();
      }
      if (fresh) done = [{ items: [], title: '' }];
      else if (done.at(-1) !== before) done = [...done, before].slice(-UNDO_LIMIT);
      undone = [];
      typing = { at: '', time: 0 };
      wrote = true;
      patch({ cut: undefined, revised: undefined, ...(redo && { held: [] }) });
      onStart(sheetId);
    }

    function draw() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (!latest || getSnapshot().sheet?.id !== sheetId) return;
      const { sources } = latest;
      // While one block is revised, that block may change or go and text may follow it. Everything else stays.
      const ops = only ? latest.ops.flatMap((op): SheetOp[] => op.op === 'add' ? [{ ...op, after: named }]
        : op.op !== 'open' && ids.get(op.id) === only ? [op] : []) : latest.ops;
      if (!ops.length) return;
      if (!wrote) {
        const fresh = isNew(ops);
        if (fresh === undefined) return;
        first(fresh);
      }
      latest = undefined;
      drawn = performance.now();
      const real = ops.flatMap((op): SheetOp[] => {
        if (op.op === 'open') return [op];
        if (op.op === 'add') return [{ ...withoutHalfFigure(op), after: op.after && ids.get(op.after) } as SheetOp];
        // Half a block never takes the place of a whole one.
        if (op.op === 'replace' && !op.done) return [];
        const id = ids.get(op.id);
        // Text for a block that isn't on this sheet is still text.
        return id ? [{ ...op, id }] : op.op === 'replace' ? [{ op: 'add', text: op.text, done: true }] : [];
      });
      const supplied = sources.map(source => toAnchor(source, { documentId, name }));
      const cited = base.flatMap(b => b.anchors ?? []);
      let n = 0;
      const { blocks, title, full, held: asking } = applySheet({ blocks: base }, real, {
        before: sentAt, sentAt, messageId, continuing, newId: () => made[n++] ??= createId(),
        bind: (text, over) => {
          const bound = bindCites(ended ? text : withoutOpenCite(text), supplied, over?.anchors, cited);
          if (over) bound.text = revisedText(bound.text, over);
          return bound;
        },
      });
      filled = !!full;
      const sheet = getSnapshot().sheet!;
      const next = carry(visible(sheet), from, blocks);
      from = blocks;
      for (const change of [...asking, ...next.held]) if (base.some(b => b.id === change.id)) held.set(change.id, change);
      put(next.items, continuing ? sheet.title : title || sheet.title, { unfinished: !only || now.unfinished, conversationId });
      if (ended) return;
      const op = ops.at(-1)!;
      const after = op.op === 'add' && op.after && ids.get(op.after);
      const at = op.op === 'replace' && !op.done ? ids.get(op.id)
        : after ? (blocks[blocks.findIndex(b => b.id === after) + 1]?.id ?? after) : blocks.at(-1)?.id;
      patch({ writing: { phase: 'writing', at, stop, mine: new Set(blocks.filter(b => !base.includes(b)).map(b => b.id)) } });
      if (!full) return;
      end('stopped');
      stop();
    }

    function end(how: SheetEnd) {
      if (ended) return;
      ended = true;
      draw();
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (reply === self) reply = undefined;
      let { sheet, cut } = getSnapshot();
      if (wrote && sheet?.id === sheetId) {
        // A small change to a sheet that broke off earlier doesn't finish it.
        const broken = !!now.unfinished && sheetId === now.id && !continuing && !redo;
        const { updatedAt } = put(visible(sheet), sheet.title, { unfinished: only ? now.unfinished : broken || filled || !(how === 'done' || how === 'paused') });
        last = { messageId, sheetId, before: done.at(-1)!, stamp: updatedAt };
        const { items, title } = last.before;
        const left = visible(sheet);
        const changed = sheet.title !== title || left.length !== items.length || left.some((b, i) => b.id !== items[i].id || !same(b, items[i]));
        // It only asked to change the reader's words, so there is nothing to undo.
        if (!changed) done = done.slice(0, -1);
        cut = filled ? 'full' : how === 'tooLong' ? how : undefined;
        if (changed && items.length) patch({ revised: updatedAt });
      } else {
        // An attempt that wrote nothing doesn't lose the way back.
        if (instead && last?.messageId === instead) last.messageId = messageId;
        if (how === 'failed' && ask === 'make') cut = how;
      }
      // An older change the reader hasn't answered still waits.
      patch({ writing: undefined, cut, held: [...getSnapshot().held.filter(change => !held.has(change.id)), ...held.values()] });
    }

    const self = {
      open, ask, end, only: named,
      // A move while waiting for a replacement belongs to the drawing, not the proof queue.
      tuned(block: SheetBlock, text: string) {
        const update = (b: SheetBlock) => b.id === block.id && same(b, block) ? { ...b, text } : b;
        base = base.map(update);
        from = from.map(update);
      },
      has: (id: string) => ids.has(id),
      write(ops: SheetOp[], sources: readonly Source[]) {
        // A round with nothing for the sheet leaves the draft standing.
        if (ended || !ops.length) return;
        latest = { ops, sources };
        // Frames stop in a hidden window, and what has arrived should reach the disk all the same.
        if (performance.now() - drawn > 400) draw();
        else frame ??= requestAnimationFrame(draw);
      },
      round(kind: 'read' | 'view') {
        draw();
        // The next round's blocks are new ones, and settle as such. Whatever isn't rewritten goes in the same step.
        made = [];
        held = new Map();
        const { writing } = getSnapshot();
        if (kind === 'read' && wrote && writing) patch({ writing: { ...writing, phase: 'lookup' } });
      },
    };
    reply = self;
    if (ask) patch({ cut: undefined, writing: { phase: 'starting', stop, mine: new Set() } });
    return self;
  }

  /** Reads the paper's sheet, with what another window saved. `use` when the reader opens it, which restarts its 30 days. */
  async function load(use = false) {
    const { sheet: front, kept } = getSnapshot();
    // The reader is done with a kept or closed sheet. Opening the dock again starts with an empty one.
    if (use && !reply && front && (kept || front.state === 'closed')) lay(newSheet(documentId));
    const read = await loadSheets(documentId).catch(() => getSnapshot().others);
    // The reader may have closed one while this was read.
    const saved = read.map(sheet => getSnapshot().others.find(item => item.id === sheet.id && item.usedAt >= sheet.usedAt) ?? sheet);
    const now = getSnapshot().sheet;
    if (now && getSnapshot().kept) return;
    const own = now && (now.updatedAt > now.createdAt) ? now : undefined;
    const found = saved.find(sheet => own ? sheet.id === own.id : sheet.state !== 'closed');
    let sheet = own && found ? mergeSheets(found, own) : own ?? found ?? now ?? newSheet(documentId);
    // A step of ours would undo the other window's changes with it.
    if (sheet.updatedAt !== own?.updatedAt) done = undone = [];
    if (use) sheet = { ...sheet, state: 'open', usedAt: Date.now() };
    patch({ sheet, others: saved.filter(item => item.id !== sheet.id) });
    if (use && (found || own)) saveSheet(sheet);
    sweep();
  }

  return {
    subscribe, getSnapshot, load,

    /** Puts the sheet of a slip in front. False when it has expired, was removed, or another is being written. */
    async show(id: string) {
      const isFront = () => {
        const { sheet, kept } = getSnapshot();
        if (sheet?.id !== id || kept) return false;
        if (sheet.state !== 'open') mark('open');
        return true;
      };
      if (isFront()) return true;
      const found = (await loadSheets(documentId).catch(() => getSnapshot().others)).find(sheet => sheet.id === id);
      if (isFront()) return true;
      if (!found || reply) return false;
      lay(found);
      saveSheet(getSnapshot().sheet!);
      return true;
    },

    ask: (asked?: State['asked']) => patch({ asked }),

    /** A reply is on its way. What it writes shows as it arrives, over the sheet as it was when the question was sent. */
    async begin(options: ReplyOptions) {
      await keeping;
      if (!getSnapshot().sheet) await load();
      reply?.end('stopped');
      const { sheet, kept } = getSnapshot();
      const again = !!options.instead && last?.messageId === options.instead && last.sheetId === sheet!.id;
      // A sheet the reader closed or kept is done with. A new question neither sends it nor writes on it.
      const past = !!kept || (sheet!.state === 'closed' && !again && options.ask !== 'continue');
      // Asked for with a button, the new one is laid out at once.
      if (past && options.ask) lay(newSheet(documentId));
      return start(options, past && !options.ask);
    },

    /**
     * The reader's own change. `at` names the field being typed in. False when the sheet is full, with nothing changed.
     */
    edit(next: Block[], title = getSnapshot().sheet!.title, at = ''): boolean {
      const { kept, keeping: busy } = getSnapshot();
      if (kept || busy) return true;
      const sheet = getSnapshot().sheet!;
      const items = visible(sheet);
      const time = Date.now();
      const prior = new Map(items.map(b => [b.id, b]));
      // What the reader wrote or changed is theirs: no reply touches it without asking.
      const stamped = next.map((b): SheetBlock => {
        const old = prior.get(b.id);
        return old && old.text === b.text && old.kind === b.kind ? b as SheetBlock : { ...b, author: 'reader', edited: time };
      });
      // A full sheet can still be shortened.
      if (isFull(next) && (next.length > items.length || length(next) > length(items))) return false;
      // A reply is one step, together with what the reader does while it is written.
      if (!reply && (!at || typing.at !== at || time - typing.time > TYPING_PAUSE)) done = [...done, { items, title: sheet.title }].slice(-UNDO_LIMIT);
      typing = { at, time };
      undone = [];
      put(stamped, title);
      return true;
    },

    // Tuning preserves the reply's ownership and both ways back to the preceding sheet.
    tune(blockId: string, text: string) {
      const { sheet, kept, keeping, revised } = getSnapshot();
      if (!sheet || kept || keeping) return;
      const items = visible(sheet);
      const i = items.findIndex(b => b.id === blockId);
      if (i < 0 || items[i].text === text) return;
      reply?.tuned(items[i], text);
      const { updatedAt } = put(items.with(i, { ...items[i], text }), sheet.title);
      if (last?.sheetId === sheet.id && last.stamp === sheet.updatedAt) last.stamp = updatedAt;
      if (revised === sheet.updatedAt) patch({ revised: updatedAt });
    },

    putPlate(blockId: string, text: string) {
      const { sheet, kept, keeping } = getSnapshot();
      if (!sheet || kept || keeping || reply) return;
      const items = visible(sheet);
      const i = items.findIndex(b => b.id === blockId);
      if (i < 0 || items[i].text === text) return;
      done = [...done, { items, title: sheet.title }].slice(-UNDO_LIMIT);
      undone = [];
      typing = { at: '', time: 0 };
      const { updatedAt } = put(items.with(i, { ...items[i], text }), sheet.title);
      patch({ revised: updatedAt });
    },

    step(back: boolean) {
      if (reply || getSnapshot().kept || getSnapshot().keeping) return;
      const step = (back ? done : undone).pop();
      if (!step) return;
      const sheet = getSnapshot().sheet!;
      (back ? undone : done).push({ items: visible(sheet), title: sheet.title });
      typing = { at: '', time: 0 };
      put(step.items, step.title);
    },

    focus: (focusId?: string) => patch({ focusId }),
    list: (listing: boolean) => patch({ listing }),
    current,

    /** Leaves a slip at the pane's edge, which brings the sheet back as it was. An empty sheet just closes. */
    aside() {
      hideSheet(documentId);
      if (!current()) return;
      mark('aside');
      setAside(documentId, true);
      book.patch({ focusId: documentId });
    },

    /** Puts the sheet with the recent ones. Returns its id for an undo, or nothing when there was nothing on it. */
    close() {
      const sheet = current();
      if (sheet) mark('closed');
      hideSheet(documentId);
      setAside(documentId, false);
      return sheet?.id;
    },

    /** The reader answers a change to their own words. What they approve is one step to undo. */
    answer(id: string, approve: boolean) {
      const { sheet, held } = getSnapshot();
      const change = held.find(item => item.id === id);
      const items = visible(sheet!);
      const at = items.findIndex(b => b.id === id);
      patch({ held: held.filter(item => item !== change) });
      if (!approve || !change || at < 0) return;
      if (!reply) done = [...done, { items, title: sheet!.title }].slice(-UNDO_LIMIT);
      undone = [];
      typing = { at: '', time: 0 };
      put(change.to ? items.with(at, { ...items[at], ...change.to, author: 'reader', edited: Date.now() }) : items.toSpliced(at, 1), sheet!.title);
    },

    /** Makes the sheet a notebook page. It stays as it is when that fails. */
    async keep() {
      const sheet = current();
      if (!sheet || reply || keeping) return;
      patch({ keeping: true });
      try {
        const saving = keepSheet(sheet);
        // A question sent meanwhile waits for it, however it ends.
        keeping = saving.catch(() => {});
        const kept = await saving;
        done = undone = [];
        setAside(documentId, false);
        patch({ kept, held: [], cut: undefined, revised: undefined });
      } finally {
        keeping = undefined;
        patch({ keeping: undefined });
      }
    },
    keepBlock: (block: SheetBlock, title: string) => keepBlock(documentId, block, title),

    /** Removes a sheet for good. False while it is being written. */
    async discard(id: string) {
      const { sheet, others } = getSnapshot();
      const front = sheet?.id === id;
      if (front && (reply || keeping)) return false;
      await removeSheet(id);
      if (!front) patch({ others: others.filter(item => item.id !== id) });
      else {
        done = undone = [];
        setAside(documentId, false);
        patch({ sheet: newSheet(documentId), cut: undefined, held: [], revised: undefined, kept: undefined });
      }
      return true;
    },
    /** Undoes a discard. The sheet is back among the recent ones. */
    restore(sheet: Sheet) {
      const back: Sheet = { ...sheet, state: 'closed' };
      saveSheet(back);
      patch({ others: [back, ...getSnapshot().others] });
    },
  };
}

const contentOf = ({ kind, text, anchors, sentAt, messageId }: SheetBlock): ReplyContent => ({ kind, text, anchors, sentAt, messageId });

/** A held change against the block as it reads now, with pages for its citations. Nothing once it would change nothing. */
export function proofOf(block: SheetBlock, change: HeldChange) {
  const before = citePages(sourceText(block), block.anchors);
  const after = citePages(change.after, change.to?.anchors);
  if (before !== after) return { before, after };
}

const same = (a: SheetBlock, b: SheetBlock) => a.text === b.text && a.kind === b.kind;

/**
 * Carries what a reply changed, `from` to `to`, over to the sheet as it is `now`. What the reader typed, moved, added or
 * deleted meanwhile stays as they left it, and a block that didn't change stays the same object, so its DOM node does too.
 */
function carry(now: SheetBlock[], from: SheetBlock[], to: SheetBlock[]) {
  const before = new Map(from.map(b => [b.id, b]));
  const after = new Set(to.map(b => b.id));
  const theirs = (b: SheetBlock) => { const old = before.get(b.id); return !!old && !same(old, b); };
  const held: HeldChange[] = [];
  const items = now.filter(b => {
    if (after.has(b.id) || !before.has(b.id)) return true;
    if (theirs(b)) held.push({ id: b.id, before: sourceText(b), after: '' });
    return theirs(b);
  });
  let spot = 0;
  for (const b of to) {
    const at = items.findIndex(item => item.id === b.id);
    const old = before.get(b.id);
    if (at < 0) {
      // Known but gone: the reader deleted it.
      if (!old) items.splice(spot++, 0, b);
      continue;
    }
    spot = at + 1;
    if (!old || same(old, b) || same(items[at], b)) continue;
    if (theirs(items[at])) held.push({ id: b.id, before: sourceText(items[at]), after: sourceText(b), to: contentOf(b) });
    else items[at] = { ...items[at], ...contentOf(b) };
  }
  return { items, held };
}

const length = (blocks: Block[]) => blocks.reduce((n, b) => n + b.text.length, 0);

export type SheetSession = ReturnType<typeof createSheetSession>;
const sessions = new Map<string, SheetSession>();

export function sheetSession(documentId: string): SheetSession {
  let session = sessions.get(documentId);
  if (!session) sessions.set(documentId, session = createSheetSession(documentId));
  return session;
}

/** A sheet at hand, or one among the recent ones. */
export const hasSheet = (session: SheetSession) => !!session.current() || !!session.getSnapshot().others.length;

/** The sheets in use in this window. They never expire under the reader's hands. */
export const openSheets = () => [...sessions.values()].flatMap(session => session.current()?.id ?? []);

let swept = false;
/** Once in a session, so that what has expired is really gone and not only out of sight. */
function sweep() {
  if (swept) return;
  swept = true;
  void recentSheets(openSheets()).catch(() => { swept = false; });
}

subscribeDocumentRemoved(id => {
  hideSheet(id);
  setAside(id, false);
  sessions.delete(id);
});
