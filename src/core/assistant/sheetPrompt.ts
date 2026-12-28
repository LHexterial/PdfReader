import type { Source } from './document';
import type { ToolScope } from './tools/policy';
import type { SheetOp } from '../sheet/stream';
import { choosePlate, figureRules, revisingPlate } from '../plates/instructions';
import { platesIn } from '../sheet/fences';
import { citePages } from '../sheet/cites';
import { sourceText, type SheetBlock } from '../sheet/model';
import { searchTokens } from '../search/tokenize';

/** The study sheet as one reply meets it. The sink alone writes: the question loop reads text and says how a round ended. */
export interface SheetSink {
  /** The open sheet for the model, or nothing. */
  open?: string;
  /** The reader asked for a sheet with a button, or asked to go on with an unfinished one. */
  ask?: 'make' | 'continue';
  /** The short id of the one block the reader is revising. */
  only?: string;
  has: (id: string) => boolean;
  /** What the reply has written so far. Called while text arrives, with the sources it may cite. */
  write: (ops: SheetOp[], sources: readonly Source[]) => void;
  /** Another round follows this one. */
  round: (kind: 'read' | 'view') => void;
}

/** What the model may see of a sheet, in characters. */
export const SHEET_CONTEXT = 40_000;

/** A block for the model. Its own source ids mean nothing in this request, so its citations go out as pages. */
const shown = (block: SheetBlock) => citePages(sourceText(block), block.anchors);
const words = (text: string) => new Set(searchTokens(text.slice(0, 4000), 'text').map(token => token.term).filter(term => term.length > 1));

/**
 * The open sheet, each block with a short id. A long sheet goes out as the sections nearest the question in full and
 * one line for every other block, so nothing on it is unknown to the model.
 */
export function sheetText(sheet: { title: string; blocks: readonly SheetBlock[]; unfinished?: boolean }, question: string, withheld = false, only?: string) {
  const { title, blocks, unfinished } = sheet;
  if (!blocks.length) return;
  const texts = blocks.map(shown);
  const full = new Set(blocks.keys());
  const line = (i: number) => texts[i].replace(/\s+/g, ' ').slice(0, 80);
  if (texts.reduce((n, text) => n + text.length, 0) > SHEET_CONTEXT) {
    full.clear();
    const asked = words(question);
    const sections: number[][] = [];
    blocks.forEach((block, i) => { if (block.kind === 'heading' || !sections.length) sections.push([i]); else sections.at(-1)!.push(i); });
    const scored = sections.map((section, at) => {
      const found = words(section.map(i => texts[i]).join('\n'));
      const heading = words(texts[section[0]].slice(0, 200));
      // Where the writing stopped comes first when it is to go on.
      return { section, score: (unfinished && at === sections.length - 1 ? 1000 : 0) + [...asked].reduce((n, term) => n + (heading.has(term) ? 3 : 0) + (found.has(term) ? 1 : 0), 0) };
    }).sort((a, b) => b.score - a.score);
    let left = SHEET_CONTEXT - blocks.reduce((n, _, i) => n + line(i).length, 0);
    const named = blocks.findIndex(block => block.id === only);
    // The block to change is always there whole.
    if (named >= 0) { full.add(named); left -= texts[named].length; }
    for (const { section } of scored) for (const i of section) if (i !== named && (left -= texts[i].length) >= 0) full.add(i);
  }
  const last = 'b' + blocks.length;
  return '\n\nOPEN SHEET. The user has this study sheet open' + (title ? ', titled “' + title + '”' : '') + ':\n'
    + texts.map((text, i) => full.has(i) ? `[b${i + 1}]\n${text}` : `[b${i + 1}] (outline only) ${line(i)}`).join('\n\n')
    + (texts.some((_, i) => !full.has(i)) ? '\n\nOnly the start of blocks marked “outline only” is shown. Never replace one of those.' : '')
    + (withheld ? '\n\nThe sheet has more blocks, which the user has not shared with you.' : '')
    + '\nPages in it, like [p. 6], are its citations. Keep each with the statement it supports.'
    + (unfinished ? `\nThe writing stopped before the end, so ${last} may be cut off. To go on, send ${last} whole with @@replace if it is incomplete, then @@add only what is missing. Never repeat a heading that is there.` : '');
}

const citations = `

CITATIONS. Cite an excerpt by its sourceId in brackets after the statement it supports, like [s3]. Use this form everywhere, on a sheet too, and never a page number. Do not infer that an excerpt is the whole page. Preserve scope and qualifiers. Quote verbatim or paraphrase without quotation marks. Check claims of absence and counts against full page reads or explicitly limit them to the excerpts. Separate reported findings from missing supporting data. A missing result table does not erase a finding in an abstract. A missing method detail does not prove a test never happened. Verify group labels and totals against the cited method. If no passage names the control or baseline, say its identity is unspecified and leave it out of every group label and cell. Cite each supporting ID explicitly, without ranges. Cite only sourceIds you were given in this request, and only for what that excerpt says. Put no citation on background knowledge.`;

const evidence = `

EVIDENCE. Use supplied evidence first. Avoid repeated lookups. When sourceIdsInOrder includes earlier IDs, reuse their original text. Empty excerpts with earlier IDs mean no new passages. When tools run out, produce the requested sheet from available sources, marking missing details as unreported.`;
const tools = '\n\nTOOLS. Never print tool syntax. For an edit fully specified by OPEN SHEET, respond directly with the sheet directives without reading the PDF. Look up what a new sheet needs before you start writing it.';
const highlights = ' If asked to highlight text, call propose_highlights with the exact quote and sourceId, even when you could simply quote the passage in chat.';

/** Shown to the model and checked by a test, like the reference they come from. */
export const sheetExamples = {
  start: `Here is a sheet on the method.
@@sheet How recall was measured
@@add
## The test

Recall was tested after an hour and after seven days [s1].
@@end`,
  guide: `Here is a guide for your exam.
@@sheet Exam study guide
@@add
## Key idea
Retrieval is recalling information without a cue.

## Self-test
Explain retrieval in your own words before checking the definition.
@@end`,
  change: `I shortened the definition, corrected the table and dropped the last note.
@@replace b2
Recall is what a reader can bring back without help.
@@replace b5
| Group | Recall |
| --- | --- |
| Pauses | 64% |
@@remove b6
@@end`,
};

// From design/phase32/reference/instructions.mjs, which the model test sends.
const sheets = `

CHOOSING THE FORM. Most questions want an ordinary answer: write one, and nothing below. Use a study sheet only when the user asks for one, or asks for material to work through and keep, such as a derivation, a structured comparison of several parts or a study guide. A request to write a study guide, exam revision guide or reusable worksheet requires @@sheet even if the user never says "sheet", unless they explicitly want chat only. A fact, a definition, a short summary or a translation never needs one. Operating the reader needs tools, not a sheet.${choosePlate}

STUDY SHEET. A document beside the PDF, written as plain lines in your reply:
@@sheet Title      starts a new sheet. Only for a new one, never before a change to the open sheet
@@add              adds what follows at the end. @@add after b3 puts it after that block
@@replace b3       replaces one block with what follows
@@remove b3        removes one block
@@end              ends the sheet part
Each stands alone on its line, with the text on the lines below it, and never inside a code fence. Give the chat one short sentence before @@sheet, then put ALL steps, formulas, examples and explanations on the sheet only. Never repeat the derivation in chat. Stop at @@end. Use headings, paragraphs, lists, tables and formulas in $$ inside it. These lines change the sheet and nothing else: use tools for the reader.
A new sheet:
${sheetExamples.start}
For a study guide to work through and keep:
${sheetExamples.guide}
CHANGING THE OPEN SHEET. You can change it. The lines take effect as your reply arrives and the user can undo them, so do what was asked without asking for confirmation. Send only what changes. To alter a block, send the whole new block after @@replace with its id: never add an altered copy with @@add. To delete, use only @@remove with the target id. Reader undo_actions is exclusively for an explicit request to undo a reader operation. Never call it for sheet changes, deletion or sheet undo. Never report a reader undo for a sheet edit.
${sheetExamples.change}`;

const asks = {
  make: '\n\nThe user pressed a button that asks for a study sheet, so this reply must write one, with @@sheet and a title. Without a topic of its own, the request is about the open PDF or the answer before it.',
  continue: '\n\nThe user asks you to go on with the open sheet where the writing stopped. Write the rest with @@replace and @@add, never @@sheet.',
};

const revising = (id: string) => `

The user is revising block ${id} of the open sheet and no other. Do to it what they ask: send the whole block after @@replace ${id}, or only @@remove ${id} when they want it gone. Text they want right below it goes after @@add after ${id}. Leave every other block alone and never start a new sheet. When they only ask about the block, answer in chat.`;

/** Everything a request says about sheets. `cited` when it supplies excerpts. */
export function sheetPrompt({ open = '', ask, only }: SheetSink, scope: ToolScope, cited: boolean) {
  const block = only && open.split('\n[' + only + ']\n')[1]?.split(/\n\n\[b\d+\]/, 1)[0];
  const revise = only ? revising(only) + (block && platesIn(block).length ? revisingPlate : '') : '';
  return (cited ? citations + evidence : '') + tools + (scope.propose ? highlights : '') + sheets + figureRules + open + (ask ? asks[ask] : '') + revise;
}

/** Follows a round's text in the conversation with the model, in place of the sheet text it wrote. */
export const draftNote = '(The study sheet text in this reply is on the sheet as a draft. It stands as it is unless you write sheet text again, which replaces all of it.)';
export const sheetNote = '(This reply also wrote on a study sheet.)';
