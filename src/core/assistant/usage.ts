// Local counters only. Never retain the provider's usage object or any part of a prompt.
export interface RequestSize {
  system: number;
  history: number;
  question: number;
  sources: number;
  images: number;
  tools: number;
  rounds: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
export function addTokens(size: RequestSize, usage: unknown) {
  if (!usage || typeof usage !== 'object') return;
  const data = usage as Record<string, unknown>;
  if (count(data.prompt_tokens)) size.promptTokens = data.prompt_tokens;
  if (count(data.completion_tokens)) size.completionTokens = data.completion_tokens;
  if (count(data.total_tokens)) size.totalTokens = data.total_tokens;
}

export function cleanSizes(raw: unknown): RequestSize[] | undefined {
  if (!Array.isArray(raw)) return;
  const result: RequestSize[] = [];
  for (const item of raw.slice(0, 32)) {
    if (!item || typeof item !== 'object') continue;
    const { system, history, question, sources, images, tools, rounds, promptTokens, completionTokens, totalTokens } = item;
    if (![system, history, question, sources, images, tools, rounds].every(count)) continue;
    result.push({ system, history, question, sources, images, tools, rounds,
      ...count(promptTokens) && { promptTokens }, ...count(completionTokens) && { completionTokens },
      ...count(totalTokens) && { totalTokens } });
  }
  return result.length ? result : undefined;
}
