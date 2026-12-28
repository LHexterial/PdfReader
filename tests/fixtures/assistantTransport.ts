import type { Completion } from '../../src/core/assistant/chat';
import type { ChatMessage } from '../../src/core/translation/aiProvider';
import { LocalizedError } from '../../src/i18n/message';

type Step = { chunks?: unknown[][]; text?: string } | { error: 'unsupported' | 'timeout' | 'failure' };

// Exercise the same callback boundary as JSON and streaming model responses.
// Snapshots contain only synthetic messages and schemas, never provider configuration.
export function assistantTransport(...steps: Step[]) {
  const requests: { messages: ChatMessage[]; tools?: unknown[] }[] = [];
  const complete: Completion = async (messages, options) => {
    options.signal?.throwIfAborted();
    requests.push(structuredClone({ messages, tools: options.tools }));
    const step = steps.shift();
    if (!step) throw new Error('Unexpected model request');
    if ('error' in step) {
      if (step.error === 'timeout') throw new DOMException('Fixture timeout', 'TimeoutError');
      throw new LocalizedError({ key: 'translate.aiHttpError', params: { status: step.error === 'unsupported' ? 400 : 503 } });
    }
    for (const chunk of step.chunks ?? []) options.onCalls?.(chunk);
    if (step.text) options.onDelta?.(step.text, step.text);
    return step.text ?? '';
  };
  return { requests, complete };
}
