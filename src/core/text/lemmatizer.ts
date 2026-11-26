const irregular = new Map(Object.entries({
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', being: 'be',
  has: 'have', had: 'have', does: 'do', did: 'do', done: 'do', went: 'go', gone: 'go', came: 'come',
  ran: 'run', written: 'write', wrote: 'write', saw: 'see', seen: 'see',
  took: 'take', taken: 'take', gave: 'give', given: 'give', found: 'find',
  thought: 'think', brought: 'bring', bought: 'buy', caught: 'catch', taught: 'teach',
  sought: 'seek', built: 'build', sent: 'send', spent: 'spend', meant: 'mean',
  felt: 'feel', kept: 'keep', left: 'leave', held: 'hold', made: 'make',
  became: 'become', began: 'begin', begun: 'begin', broke: 'break', broken: 'break',
  chose: 'choose', chosen: 'choose', drew: 'draw', drawn: 'draw', grew: 'grow', grown: 'grow',
  drove: 'drive', driven: 'drive', fell: 'fall', fallen: 'fall', flew: 'fly', flown: 'fly',
  knew: 'know', known: 'know', led: 'lead', learnt: 'learn', lost: 'lose', met: 'meet',
  paid: 'pay', rose: 'rise', risen: 'rise', said: 'say',
  showed: 'show', shown: 'show', spoke: 'speak', spoken: 'speak',
  stood: 'stand', understood: 'understand', told: 'tell', won: 'win',
  children: 'child', people: 'person', men: 'man', women: 'woman', teeth: 'tooth',
  feet: 'foot', mice: 'mouse', geese: 'goose', criteria: 'criterion', indices: 'index',
  matrices: 'matrix', vertices: 'vertex', appendices: 'appendix', axes: 'axis',
  analyses: 'analysis', bases: 'basis', crises: 'crisis', diagnoses: 'diagnosis',
  hypotheses: 'hypothesis', theses: 'thesis', syntheses: 'synthesis',
  phenomena: 'phenomenon', media: 'medium', data: 'datum', curricula: 'curriculum',
  formulae: 'formula', bacteria: 'bacterium', alumni: 'alumnus', stimuli: 'stimulus',
  spectra: 'spectrum', strata: 'stratum', leaves: 'leaf', lives: 'life', halves: 'half',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad', further: 'far', furthest: 'far',
}));

export function getLemmaCandidates(word: string): string[] {
  const form = word.trim().toLowerCase().replace(/’/g, "'");
  if (!form) return [];
  const candidates = new Set([form]);
  const add = (...stems: string[]) => stems.forEach((stem) => {
    if (stem.length > 1) candidates.add(stem);
  });
  const mapped = irregular.get(form);
  if (mapped) add(mapped);
  if (form.endsWith("'s")) add(form.slice(0, -2));
  if (form.length < 4) return [...candidates];

  if (form.endsWith('ies')) add(form.slice(0, -3) + 'y', form.slice(0, -1));
  if (/(?:ches|shes|sses|zzes|xes|oes)$/.test(form)) add(form.slice(0, -2));
  if (form.endsWith('zzes')) add(form.slice(0, -3));
  if (/[^su]s$/.test(form)) add(form.slice(0, -1));
  if (form.endsWith('es')) add(form.slice(0, -2));
  if (form.endsWith('ves')) add(form.slice(0, -3) + 'f', form.slice(0, -3) + 'fe');
  if (form.endsWith('ied')) add(form.slice(0, -3) + 'y');
  const suffix = /(?:ing|est|ed|er)$/.exec(form)?.[0];
  if (suffix) {
    const stem = form.slice(0, -suffix.length);
    if (/[^aeiou]i$/.test(stem)) add(stem.slice(0, -1) + 'y');
    if (/([bdgklmnprt])\1$/.test(stem)) add(stem.slice(0, -1));
    add(stem, stem + 'e');
    if (suffix === 'ing' && stem.endsWith('y')) add(stem.slice(0, -1) + 'ie');
  }
  if (form.endsWith('ly')) {
    const stem = form.slice(0, -2);
    if (stem.endsWith('i')) add(stem.slice(0, -1) + 'y');
    if (stem.endsWith('al')) add(stem.slice(0, -2));
    add(stem, stem + 'e', stem + 'le');
    if (form.endsWith('lly')) add(form.slice(0, -1));
  }
  return [...candidates];
}
