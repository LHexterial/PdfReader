/*
 * Phase 34: formulas for function plates. Text in, a plain closure out. No eval, no Function, no property
 * access, no assignment, no loops: the grammar below is all there is.
 *
 *   sum := term (('+' | '-') term)*      term := unary (('*' | '/') unary)*
 *   unary := ('+' | '-') unary | power     power := atom ('^' unary)?
 *   atom := number | name | name '(' sum (',' sum)* ')' | '(' sum ')'
 */
/** Within 2e-7 everywhere (Abramowitz and Stegun 7.1.26). Power and normal-probability curves need it. */
function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const tail = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return x < 0 ? tail - 1 : 1 - tail;
}
type Node = (v: Float64Array) => number;
const FUNCTIONS = new Map(Object.entries<[number, (...args: number[]) => number]>({
  sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan], asin: [1, Math.asin], acos: [1, Math.acos], atan: [1, Math.atan],
  sinh: [1, Math.sinh], cosh: [1, Math.cosh], tanh: [1, Math.tanh], exp: [1, Math.exp], ln: [1, Math.log], log: [1, Math.log10],
  log2: [1, Math.log2], sqrt: [1, Math.sqrt], abs: [1, Math.abs], floor: [1, Math.floor], ceil: [1, Math.ceil], sign: [1, Math.sign], erf: [1, erf],
  min: [2, Math.min], max: [2, Math.max],
}));
const CONSTANTS = new Map([['pi', Math.PI], ['e', Math.E]]);
export const reserved = new Set([...FUNCTIONS.keys(), ...CONSTANTS.keys(), 'x']);
export const LIMITS = { length: 200, nodes: 80, depth: 24 };

export class FormulaError extends Error {}

export function compile(source: string, names: readonly string[] = []) {
  if (typeof source !== 'string' || !source.trim() || source.length > LIMITS.length) throw new FormulaError('length');
  const tokens: { name?: string; number?: number; sign?: string }[] = [];
  const pattern = /\s*(?:((?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)|([a-z][a-z0-9_]*)|([-+*/^(),]))/iy;
  while (pattern.lastIndex < source.trimEnd().length) {
    const at = pattern.lastIndex;
    const match = pattern.exec(source);
    if (!match) throw new FormulaError('character at ' + at);
    tokens.push(match[1] !== undefined ? { number: Number(match[1]) } : match[2] ? { name: match[2] } : { sign: match[3] });
  }
  const known = new Map([['x', 0], ...names.map((name, i) => [name, i + 1] as const)]);
  let at = 0, nodes = 0, depth = 0;
  const is = (sign: string) => tokens[at]?.sign === sign;
  const take = (sign: string) => { if (!is(sign)) throw new FormulaError('expected ' + sign); at++; };
  const node = (fn: Node) => { if (++nodes > LIMITS.nodes) throw new FormulaError('too long'); return fn; };
  const inside = (parse: () => Node) => { if (++depth > LIMITS.depth) throw new FormulaError('too deep'); const fn = parse(); depth--; return fn; };

  function sum() {
    let left = term();
    while (is('+') || is('-')) {
      const plus = tokens[at++].sign === '+', a = left, b = term();
      left = node(plus ? v => a(v) + b(v) : v => a(v) - b(v));
    }
    return left;
  }
  function term() {
    let left = unary();
    while (is('*') || is('/')) {
      const times = tokens[at++].sign === '*', a = left, b = unary();
      left = node(times ? v => a(v) * b(v) : v => a(v) / b(v));
    }
    return left;
  }
  function unary() {
    if (!is('-') && !is('+')) return power();
    const minus = tokens[at++].sign === '-';
    const a = inside(unary);
    return node(minus ? v => -a(v) : a);
  }
  function power() {
    const base = atom();
    if (!is('^')) return base;
    at++;
    const exponent = inside(unary);
    return node(v => base(v) ** exponent(v));
  }
  function atom() {
    const token = tokens[at++];
    if (!token) throw new FormulaError('ends early');
    if (token.number !== undefined) return node(() => token.number!);
    if (token.sign === '(') { const inner = inside(sum); take(')'); return inner; }
    if (!token.name) throw new FormulaError('unexpected ' + token.sign);
    const lower = token.name.toLowerCase();
    const fn = is('(') && FUNCTIONS.get(lower);
    if (fn) {
      take('(');
      const args = [inside(sum)];
      while (is(',')) { at++; args.push(inside(sum)); }
      take(')');
      if (args.length !== fn[0]) throw new FormulaError(token.name + ' takes ' + fn[0]);
      const [a, b] = args, call = fn[1];
      return node(b ? v => call(a(v), b(v)) : v => call(a(v)));
    }
    // A declared E or X shadows the case-insensitive built-in only for that spelling.
    const slot = known.get(token.name) ?? (lower === 'x' ? 0 : undefined);
    if (slot !== undefined) return node(v => v[slot]);
    const value = CONSTANTS.get(lower);
    if (value !== undefined) return node(() => value);
    throw new FormulaError('unknown name ' + token.name);
  }

  const run = sum();
  if (at !== tokens.length) throw new FormulaError('left over');
  // One array is reused for every sample, so drawing 240 points allocates nothing.
  const values = new Float64Array(names.length + 1);
  return (x: number, params: Readonly<Record<string, number>> = {}) => {
    values[0] = x;
    for (let i = 0; i < names.length; i++) values[i + 1] = params[names[i]];
    return run(values);
  };
}
