/*
 * Phase 34: what the model is told about plates. It replaces "Its plates join with Phase 34" in
 * src/core/assistant/sheetPrompt.ts. Same wording as design/phase32/reference/instructions.mjs, which the model test used,
 * cut to the two types this phase draws and with one line for each thing drawing them taught us.
 */
export const plateExamples = {
  function: { v: 1, type: 'function', title: 'More data, less overlap', x: { min: -1, max: 2, label: 'estimated effect' }, y: { min: 0 },
    params: [{ id: 'n', label: 'sample size', min: 4, max: 60, step: 1, value: 12 }],
    curves: [{ id: 'none', label: 'no effect', expr: 'sqrt(n/(2*pi))*exp(-n*x^2/2)' }, { id: 'treated', label: 'true effect', expr: 'sqrt(n/(2*pi))*exp(-n*(x-0.6)^2/2)', main: true }] },
  chart: { v: 1, type: 'chart', mark: 'line', title: 'Recall by delay', origin: 'paper', cites: ['s2'], x: { label: 'days' }, y: { label: 'recall, %', min: 0 },
    series: [{ id: 'pause', label: 'with pauses', main: true, points: [[0, 82], [1, 71], [7, 64]] }, { id: 'plain', label: 'without', points: [[0, 83], [1, 60], [7, null]] }] },
  bars: { v: 1, type: 'chart', mark: 'bar', title: 'Readers needed per group', highlight: 'Small', y: { label: 'readers' }, series: [{ id: 'r', label: 'readers', points: [['Large', 26], ['Medium', 64], ['Small', 394]] }] },
};
const examples = Object.values(plateExamples).map(plate => '```plate\n' + JSON.stringify(plate) + '\n```').join('\n');

/** Joins CHOOSING THE FORM, after its sentences on study sheets. */
export const choosePlate = ' Use a plate only when the user asks for a picture, or when a relationship between quantities can’t be followed without one. A fact, a definition, a short summary or a translation never needs one.';

export const figureRules = `

PLATE. A drawn figure: one fence holding one JSON object, in an answer or on a sheet. Types: function (curves with sliders), chart (line, bar, scatter, area) and flow (a sequence of steps or decisions). Examples:
${examples}
Rules. Valid JSON, no comments. ids are short, start with a letter and are unique in the plate. Keep labels under 30 characters. Formulas use x, the slider ids, numbers, + - * / ^, pi, e, and sin cos tan asin acos atan sinh cosh tanh exp ln log log2 erf sqrt abs floor ceil sign min max, and no others. Write every multiplication. Check that each curve enters the frame at default values and every slider changes a visible curve. Omit unused sliders. Use only requested sliders. The independent variable is always x, even for labels n, t or 练习次数. All other variables must be declared slider ids. Leave y bounds automatic unless needed. Inline constants. State assumptions, units and approximations. Check the formula against a known boundary value, and verify that the prose describes what the slider changes. At most 5 curves, 4 sliders, 6 series and 600 points. Check the number of groups against the method, and keep all groups. Do not assign a baseline to a group unless the source identifies it. Bars take names as x, other charts take numbers. Bars and areas start at 0. "log":true on an axis needs values above 0. A value that isn't reported is null, never 0 or a guess. If a group has no measurements, describe the groups in text. Never put different units (e.g. percentages and counts) on one axis. "main":true marks the one line the figure is about. "origin":"paper" with "cites" only when the numbers come from an excerpt you were given. Add "approximate":true when you read values off a picture. Otherwise leave all three out, and say in the text that the figure is an illustration. Give the formula of a function plate in the text as well. To change a plate, send the whole plate again and alter only what was asked. "at" on a slider is where the user left it: keep it unless asked. For procedures use type "flow", direction "down" or "right", nodes [{"id":"a","label":"Start","kind":"step","cites":["s1"]},{"id":"b","label":"Done","kind":"end"}] and edges [{"from":"a","to":"b"}]. Node kinds: step, decision, end. Arrows may have label and dashed. Use supplied sources for steps, never invent citations. Prefer up to 12 nodes, maximum 40 nodes and 60 arrows. For any other kind of diagram, use words, a list or a table.`;

export const correctionInstructions = 'Correct the figure so that every listed problem is fixed. Reply with one ```plate fence per input figure in order, holding only its corrected JSON. No extra text. Preserve the requested controls. Remove unnecessary sliders if their formulas need unsupported functions. Keep every series and point unchanged, including nulls. Never invent values or hide a unit conflict. Use x for the independent variable even if labelled n or t.';
/** The user message of a correction. The reasons are the checker's own words. */
export const correctionRequest = (failed: readonly { source: string; problems: string[] }[]) => failed.map(({ source, problems }, i) => `Figure ${i + 1}\nProblems:\n${problems.map(p => '- ' + p).join('\n')}\n\`\`\`plate\n${source}\n\`\`\``).join('\n\n');

export const revisingPlate = ' The block is a plate. Answer with the whole plate fence, changed only as asked.';
