export const PERF = process.env.LEXIPDF_PERF === '1';

export function budget(ms: number): number {
  return PERF ? ms : ms * 4;
}
