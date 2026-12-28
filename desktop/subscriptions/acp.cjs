'use strict';

// Protocol validation only. No CLI, auth, filesystem or terminal implementation.
function personalMethod(initializeResult) {
  const methods = initializeResult?.authMethods;
  return Array.isArray(methods) && methods.some(m => m?.id === 'oauth-personal') ? 'oauth-personal' : null;
}

function receiveTurn(sessionId, promptId, emit) {
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    return { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } };
  };
  return {
    stop,
    receive(message) {
      if (stopped) return;
      if (message?.jsonrpc !== '2.0') return stop();
      if (message.method === 'session/update' && message.id === undefined) {
        if (message.params?.sessionId !== sessionId) return;
        const update = message.params.update;
        if (update?.sessionUpdate !== 'agent_message_chunk' || update.content?.type !== 'text'
          || typeof update.content.text !== 'string') return stop();
        emit({ type: 'delta', text: update.content.text });
      } else if (message.method !== undefined) {
        // Never delegate a file, terminal, MCP or permission request to the host.
        const cancel = stop();
        if (typeof message.id !== 'string' && !Number.isSafeInteger(message.id)) return cancel;
        return [{ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Not supported' } }, cancel];
      } else if (message.id === promptId) {
        stopped = true;
        const reason = message.result?.stopReason;
        emit({ type: message.error ? 'error' : reason === 'end_turn' ? 'done' : reason === 'cancelled' ? 'cancelled' : 'error' });
      }
    },
  };
}

module.exports = { receiveTurn, personalMethod };
