import type { AiProviderConfig } from '../../types';
import { streamChatCompletion } from './aiProvider';

export async function testAiConnection(config: AiProviderConfig, signal?: AbortSignal) {
  await streamChatCompletion({ ...config, streaming: false },
    [{ role: 'user', content: 'Reply with just OK.' }], { timeoutMs: 10_000, signal });
}
