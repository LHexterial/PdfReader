'use strict';

// No ambient transport, account discovery, or credentials. The caller owns the stream.
const allowed = new Set(['search_document', 'read_page', 'go_to', 'propose_highlights', 'propose_notes',
  'propose_bookmarks', 'propose_reading_notes', 'propose_text_revision']);
const maxBytes = 512 * 1024;

function check(ok) {
  if (!ok) throw new Error('invalid_response');
}
function visibleModels(data) {
  if (!Array.isArray(data?.models)) return [];
  return data.models.flatMap(m => m?.visibility === 'list' && typeof m.slug === 'string' && m.slug.trim()
    ? [{ model: m.slug, label: typeof m.display_name === 'string' ? m.display_name : m.slug }] : []);
}

function requestBody(model, messages, tools = []) {
  check(typeof model === 'string' && model.trim() && Array.isArray(messages) && messages.length);
  const input = [];
  const instructions = [];
  for (const { role, content, tool_calls, tool_call_id } of messages) {
    if (typeof content !== 'string') throw new Error('unsupported_image');
    if (role === 'system') instructions.push(content);
    else if (role === 'tool') {
      check(typeof tool_call_id === 'string' && tool_call_id);
      input.push({ type: 'function_call_output', call_id: tool_call_id, output: content });
    } else {
      check(role === 'assistant' || role === 'user');
      if (content) input.push({ role, content });
      for (const call of tool_calls ?? []) {
        check(role === 'assistant' && allowed.has(call.function?.name));
        input.push({ type: 'function_call', call_id: call.id, name: call.function.name, arguments: call.function.arguments });
      }
    }
  }
  const functions = tools.map(tool => {
    const { name, description, parameters } = tool.function ?? {};
    check(tool.type === 'function' && allowed.has(name) && parameters?.type === 'object');
    return { type: 'function', name, description, parameters, strict: true };
  });
  const body = { model, store: false, stream: true, instructions: instructions.join('\n'), input, tools: functions };
  if (Buffer.byteLength(JSON.stringify(body)) > maxBytes) throw new Error('request_too_large');
  return body;
}

async function* events(response, signal) {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(response.status === 429 ? 'rate_limited' :
      [401, 403].includes(response.status) ? 'authorization_required' : 'request_failed');
  }
  check(response.body);
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > 4 * maxBytes) throw new Error('response_too_large');
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        let event;
        try { event = JSON.parse(data); } catch { throw new Error('invalid_response'); }
        yield event;
      }
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

function createCompletion(model, transport) {
  return async (messages, { signal, tools, onDelta, onCalls, onUsage }) => {
    signal.throwIfAborted();
    const body = requestBody(model, messages, tools);
    const names = new Set(body.tools.map(t => t.name));
    const response = await transport(body, signal);
    let text = '';
    for await (const event of events(response, signal)) {
      signal.throwIfAborted();
      check(typeof event?.type === 'string');
      if (event.type === 'response.output_text.delta') {
        check(typeof event.delta === 'string');
        text += event.delta;
        onDelta?.(event.delta, text);
      } else if (['response.failed', 'response.incomplete', 'error'].includes(event.type)) {
        const code = event.response?.error?.code ?? event.code;
        throw new Error(['insufficient_quota', 'rate_limit_exceeded'].includes(code) ? 'rate_limited' : 'request_failed');
      } else if (event.type === 'response.completed') {
        const result = event.response;
        check(result?.status === 'completed' && Array.isArray(result.output));
        const ids = new Set();
        // Only the final, complete output authorizes a tool proposal. Never execute partial arguments.
        const calls = [];
        for (const item of result.output) {
          if (item?.type === 'message' || item?.type === 'reasoning') continue;
          check(item?.type === 'function_call' && names.has(item.name) && calls.length < 8 &&
            typeof item.call_id === 'string' && item.call_id && !ids.has(item.call_id) &&
            typeof item.arguments === 'string' && (!item.status || item.status === 'completed'));
          ids.add(item.call_id);
          calls.push({ id: item.call_id, type: 'function', function: { name: item.name, arguments: item.arguments } });
        }
        check(text.trim() || calls.length);
        const tokens = result.usage?.total_tokens;
        if (Number.isSafeInteger(tokens) && tokens >= 0) onUsage?.(tokens);
        signal.throwIfAborted();
        if (calls.length) check(onCalls?.(calls));
        return text.trim();
      }
    }
    throw new Error('interrupted');
  };
}

module.exports = { createCompletion, visibleModels };
