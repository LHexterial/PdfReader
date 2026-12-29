import type { Completion } from './chat';
import { readPlate } from '../plates/schema';
import { correctionInstructions, correctionRequest } from '../plates/instructions';
import { mapPlateFences, platesIn } from '../sheet/fences';

export interface FailedPlate { source: string; problems: string[] }
type Sources = readonly { page: number }[];

export function failedPlates(text: string, sources: Sources = []): (FailedPlate & { n: number })[] {
  return platesIn(text).flatMap(({ source, closed }, n) => {
    const problems = closed && readPlate(source, sources).problems;
    return problems ? [{ n, source, problems }] : [];
  });
}

/** A stop may arrive immediately after the opening word, before its newline. */
export function withoutHalfPlate(text: string) {
  const last = platesIn(text + '\n').at(-1);
  return last && !last.closed ? text.slice(0, last.index).trimEnd() : text;
}

// A correction has no access to the paper. Keep observations, missing values and their sources intact.
function preservesData(failed: FailedPlate, source: string) {
  if (failed.problems.some(p => p.includes('mixed units'))) return false;
  let original;
  try { original = JSON.parse(failed.source); }
  catch { return !/"(?:points|rows|events|edges|nodes)"\s*:/.test(failed.source); }
  const fixed = JSON.parse(source);
  if (original?.type === 'compare' || original?.type === 'timeline' || original?.type === 'concept') {
    const keys = original.type === 'compare' ? ['columns', 'rows'] : original.type === 'concept' ? ['nodes', 'edges'] : ['events'];
    return fixed.type === original.type && [...keys, 'cites'].every(k => JSON.stringify(original[k]) === JSON.stringify(fixed[k]));
  }
  if (!Array.isArray(original?.series)) return true;
  if (fixed.type !== 'chart' || fixed.series.length !== original.series.length) return false;
  return original.series.every((series: unknown, i: number) =>
    series && typeof series === 'object' && 'points' in series &&
    JSON.stringify(series.points) === JSON.stringify(fixed.series[i].points));
}

export async function requestCorrection(complete: Completion, failed: readonly FailedPlate[],
  sources: Sources, signal: AbortSignal): Promise<(string | undefined)[]> {
  signal.throwIfAborted();
  if (!failed.length) return [];
  const unchanged = failed.map(() => undefined);
  try {
    let incomplete = false;
    const answer = await complete([
      { role: 'system', content: correctionInstructions },
      { role: 'user', content: correctionRequest(failed) },
    ], { signal, onEnd: reason => { incomplete ||= reason === 'length' || reason === 'tools'; } });
    signal.throwIfAborted();
    const fixes = platesIn(answer);
    if (incomplete || fixes.length !== failed.length || fixes.some(f => !f.closed) || mapPlateFences(answer, () => '').trim())
      return unchanged;
    return fixes.map(({ source }, i) => readPlate(source, sources).plate && preservesData(failed[i], source) ? source : undefined);
  } catch {
    signal.throwIfAborted();
    return unchanged;
  }
}
