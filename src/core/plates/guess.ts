/*
 * Guess first: the plate as it stands while the reader draws their expectation of the main line, and after the answer is shown.
 * Until then the answer is left out of the scene, so it is in no path, reading or hidden table. Only its name stays, in the key.
 */
import { linePath, readingLines, SAMPLED, stopAt, valueText, type Mark, type Scene, type Stop } from './geometry';
import type { PlateData } from './schema';

/** Stop and value of each point. Absent until the first one moves. */
export interface Guess { shown: boolean; points?: [k: number, v: number][] }
export interface Grip { k: number; v: number; x: number; y: number }
type GuessScene = Scene & { grips?: Grip[] };

const mainOf = (marks: readonly { main: boolean }[]) => Math.max(0, marks.findIndex(m => m.main));

/** Function plots and line charts whose main line has two points in the frame. */
export function guessable(plate: PlateData) {
  if (plate.type !== 'chart') return plate.type === 'function';
  const { min = -Infinity, max = Infinity } = plate.x;
  return plate.mark === 'line' && plate.series[mainOf(plate.series)].points.filter(([x, y]) => y !== null && +x >= min && +x <= max).length > 1;
}
/** What was guessed at. A moved slider is still the same question, a rewritten plate isn't. */
export const question = (plate: PlateData) => JSON.stringify(plate, (key, value) => key === 'at' ? undefined : value);

/** A finger's width. Two points closer than this can't be told apart by touch. */
const ROOM = 44;
/** Up to five stops, about evenly apart on paper. In a chart they stand on the line's own points, so each has an answer to compare. */
function places(scene: Scene, i: number) {
  if (scene.curve) return SAMPLED;
  const own = (scene.stops as Stop[]).flatMap((s, k) => s.values.some(v => v.i === i && !v.missing) ? { k, x: s.x } : []);
  const last = own.at(-1)!, out = [own[0]];
  for (const n of [1, 2, 3]) {
    const x = own[0].x + (last.x - own[0].x) * n / 4;
    const s = own.reduce((best, s) => Math.abs(s.x - x) < Math.abs(best.x - x) ? s : best);
    if (s.x - out.at(-1)!.x >= ROOM && last.x - s.x >= ROOM) out.push(s);
  }
  return [...out, last].map(s => s.k);
}

export function guessScene(scene: Scene, { shown, points }: Guess, name: (label: string) => string): GuessScene {
  const { box, marks, curve, stop, stops } = scene, Y = scene.Y!, V = scene.V!;
  const i = mainOf(marks), answer = marks[i];
  // It starts level, half way up, which says nothing about the answer.
  const middle = V((box.t + box.b) / 2);
  const grips = (points ?? places(scene, i).map<[number, number]>(k => [k, middle]))
    .map<Grip>(([k, v]) => ({ k, v, x: stopAt(scene, k).x, y: Math.min(box.b, Math.max(box.t, Y(v))) }));
  const line: Mark = { id: '~', label: name(answer.label), main: false, guess: true, i: marks.length, kind: 'line',
    d: linePath(grips.map(p => [p.x, p.y])) };
  const add = (s: Stop, values = s.values): Stop => {
    const j = grips.findIndex(p => p.x >= s.x), b = grips[j], a = grips[j - 1] ?? b;
    if (!b || a.x > s.x) return { ...s, values };
    const y = a === b ? b.y : a.y + (b.y - a.y) * (s.x - a.x) / (b.x - a.x);
    return { ...s, values: [...values, { i: line.i, label: line.label, text: valueText(V(y), true), y }] };
  };
  const at = (s: Stop) => add(s, shown ? s.values : s.values.filter(v => v.i !== i));
  return { ...scene, grips: shown ? undefined : grips,
    // Room for both from the start, so showing the answer moves nothing.
    readingLines: Math.max(scene.readingLines, readingLines(grips.map(p => add(stopAt(scene, p.k))), scene.width)),
    // The sliders may have moved the answer since it was laid out.
    marks: [...marks.with(i, shown ? { ...answer, answer: true, d: curve ? curve(i, scene.positions!) : answer.d }
      : { ...answer, hidden: true, d: undefined, dots: undefined }), line],
    stops: curve ? stops : (stops as Stop[]).map(at), stop: stop && ((k, positions) => at(stop(k, positions))) };
}
