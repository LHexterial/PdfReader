/*
 * Phase 33–34 reference: what the model is told about study sheets and plates. It joins the system text the app already
 * sends. Every example here is checked by readPlate in check.mjs. Port to the prompt builder with 33 WP6 and 34 WP1.
 */
export const plateExamples = {
  function: { v: 1, type: 'function', title: 'More data, less overlap', x: { min: -1, max: 2, label: 'estimated effect' }, y: { min: 0 },
    params: [{ id: 'n', label: 'sample size', min: 4, max: 60, step: 1, value: 12 }],
    curves: [{ id: 'none', label: 'no effect', expr: 'sqrt(n/(2*pi))*exp(-n*x^2/2)' },
      { id: 'treated', label: 'true effect', expr: 'sqrt(n/(2*pi))*exp(-n*(x-0.6)^2/2)', main: true }] },
  chart: { v: 1, type: 'chart', mark: 'line', title: 'Recall by delay', origin: 'paper', cites: ['s2'], x: { label: 'days' }, y: { label: 'recall, %', min: 0 },
    series: [{ id: 'pause', label: 'with pauses', main: true, points: [[0, 82], [1, 71], [7, 64]] }, { id: 'plain', label: 'without', points: [[0, 83], [1, 60], [7, null]] }] },
  flow: { v: 1, type: 'flow', title: 'How passages were chosen', direction: 'down',
    nodes: [{ id: 'all', label: 'All passages' }, { id: 'long', label: 'Over 200 words?', kind: 'decision' }, { id: 'used', label: 'Used', kind: 'end', main: true }],
    edges: [{ from: 'all', to: 'long' }, { from: 'long', to: 'used', label: 'yes' }] },
  concept: { v: 1, type: 'concept', title: 'What drives recall', nodes: [{ id: 'pause', label: 'Pauses', cites: ['s1'] }, { id: 'recall', label: 'Recall', cites: ['s1'], main: true }],
    edges: [{ from: 'pause', to: 'recall', label: 'raise', cites: ['s1'] }] },
  timeline: { v: 1, type: 'timeline', title: 'The study', events: [{ when: 'Day 0', at: 0, label: 'Reading', cites: ['s1'] }, { when: 'Day 7', at: 7, label: 'Recall test', main: true }] },
  compare: { v: 1, type: 'compare', title: 'Two groups', columns: ['Readers', 'Recall'],
    rows: [{ label: 'Pauses', cells: ['64', { text: '64%', cites: ['s2'] }] }, { label: 'Control', cells: ['61', null] }] },
};

const examples = Object.values(plateExamples).map(plate => '```plate\n' + JSON.stringify(plate) + '\n```').join('\n');

/** Shown to the model. check.mjs checks the examples. */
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

/** Takes the place of the app's present page form, so that the model is never told both. */
export const pageCitation = 'Cite only supplied pages as [p. N].';
export const sourceCitation = 'Cite only supplied excerpts, by sourceId, as [s3].';

export const figureRules = `\n\nPLATE. A drawn figure, one fence holding one JSON object, in an answer or on a sheet. Types: function (curves with sliders), chart (line, bar, scatter, area), flow, concept, timeline, compare. One example of each:
${examples}
Rules. Valid JSON, no comments. ids are short, start with a letter and are unique in the plate. Formulas use x, the slider ids, numbers, + - * / ^, pi, e, and sin cos tan asin acos atan sinh cosh tanh exp ln log log2 erf sqrt abs floor ceil sign min max, and no others. Write every multiplication. Check that each curve enters the frame at default values and every slider changes a visible curve. Omit unused sliders. Use only requested sliders. Variables must be x or declared slider ids. Inline constants. State assumptions, units and approximations. Check the formula against a known boundary value, and verify that the prose describes what the slider changes. At most 5 curves, 4 sliders, 6 series, 40 nodes. In a compare plate, columns names the cells only: every row has one cell per column, and its label is not a column. Put citations in row.cites, never an extra cell. Check the number of groups against the method, and keep all groups. Do not assign a baseline to a group unless the source identifies it. Bars take names as x, other charts take numbers. A value that isn't reported is null, never 0 or a guess. "origin":"paper" with "cites" only when the numbers come from an excerpt you were given. Otherwise leave both out, and say in the text that the figure is an illustration. Give the formula of a function plate in the text as well.`;

export const formatInstructions = `

CITATIONS. Cite an excerpt by its sourceId in brackets after the statement it supports, like [s3]. Use this form everywhere, on a sheet too, and never a page number. Do not infer that an excerpt is the whole page. Preserve scope and qualifiers. Quote verbatim or paraphrase without quotation marks. Check claims of absence and counts against full page reads or explicitly limit them to the excerpts. Separate reported findings from missing supporting data. A missing result table does not erase a finding in an abstract. A missing method detail does not prove a test never happened. Verify group labels and totals against the cited method. If no passage names the control or baseline, say its identity is unspecified and leave it out of every group label and cell. Cite each supporting ID explicitly, without ranges. Cite only sourceIds you were given in this request, and only for what that excerpt says. Put no citation on background knowledge.

TOOLS. Use supplied evidence first. Avoid repeated lookups. When sourceIdsInOrder includes earlier IDs, reuse their original text. Empty excerpts with earlier IDs mean no new passages. When tools run out, produce the requested sheet from available sources, marking missing details as unreported. Never print tool syntax. If asked to highlight text, call propose_highlights with the exact quote and sourceId, even when you could simply quote the passage in chat. For an edit fully specified by OPEN SHEET, respond directly with the sheet directives without reading the PDF.

CHOOSING THE FORM. Most questions want an ordinary answer: write one, and nothing below. Use a study sheet only when the user asks for one, or asks for material to work through and keep, such as a derivation, a structured comparison of several parts or a study guide. A request to write a study guide, exam revision guide or reusable worksheet requires @@sheet even if the user never says "sheet", unless they explicitly want chat only. Use a plate only when the user asks for a picture, or when a relationship between quantities can't be followed without one. A fact, a definition, a short summary or a translation never needs either. Operating the reader needs tools, not a sheet.

STUDY SHEET. A document beside the PDF, written as plain lines in your reply:
@@sheet Title      starts a new sheet. Only for a new one, never before a change to the open sheet
@@add              adds what follows at the end. @@add after b3 puts it after that block
@@replace b3       replaces one block with what follows
@@remove b3        removes one block
@@end              ends the sheet part
Each stands alone on its line, with the text on the lines below it, and never inside a code fence. Give the chat one short sentence before @@sheet, then put ALL steps, formulas, examples and explanations on the sheet only. Never repeat the derivation in chat. Stop at @@end. Use headings, paragraphs, lists, tables, formulas in $$ and plates inside it. These lines change the sheet and nothing else: use tools for the reader.
A new sheet:
${sheetExamples.start}
For a study guide to work through and keep:
${sheetExamples.guide}
CHANGING THE OPEN SHEET. You can change it. The lines take effect as your reply arrives and the user can undo them, so do what was asked without asking for confirmation. Send only what changes. To alter a block, a figure included, send the whole new block after @@replace with its id: never add an altered copy with @@add. To delete, use only @@remove with the target id. Reader undo_actions is exclusively for an explicit request to undo a reader operation. Never call it for sheet changes, deletion or sheet undo. Never report a reader undo for a sheet edit.
${sheetExamples.change}${figureRules}`;

export const standaloneCorrection = 'Correct the figure and its explanation together. Return the revised short explanation and exactly one plate fence. Preserve every comparison row, requested slider, test design and units. Check the formula, examples and direction against each other. Omit unsupported claims. No sheet directives or tool calls.';
export const correctionInstructions = 'Correct the figure so that every listed problem is fixed. Reply with one ```plate fence per input figure in order, holding only its corrected JSON. No extra text. Preserve the requested controls. Remove unnecessary sliders if their formulas need unsupported functions. Preserve unrelated data.';
