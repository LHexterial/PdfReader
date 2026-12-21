export function nextMatchIndex(current: number, step: 1 | -1, count: number) {
  if (!count) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}
