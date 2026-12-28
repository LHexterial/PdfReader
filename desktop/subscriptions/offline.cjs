'use strict';

const { createSession } = require('./session.cjs');
const { personalMethod, receiveTurn } = require('./acp.cjs');

async function checkResponses() {
  const session = createSession();
  const model = 'offline';
  const chunks = [];
  try {
    await session.connect(async () => ({
      models: [{ slug: model, visibility: 'list' }],
      close() {},
      async transport(body) {
        if (body.store !== false || !body.stream) throw new Error('unexpected_request');
        const events = [
          { type: 'response.output_text.delta', delta: 'Example ' },
          { type: 'response.output_text.delta', delta: '[p. 1]' },
          { type: 'response.completed', response: { status: 'completed', output: [{ type: 'message' }] } },
        ];
        return new Response(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join(''));
      },
    }));
    const answer = await session.run('sample', model, [{ role: 'user', content: 'Example' }],
      { onDelta: delta => chunks.push(delta) });
    return answer === 'Example [p. 1]' && chunks.length === 2;
  } finally { session.disconnect(); }
}

function checkAcp() {
  const result = [];
  const turn = receiveTurn('offline', 1, event => result.push(event));
  const update = { jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'offline',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Example' } } } };
  turn.receive(update);
  const rejected = turn.receive({ jsonrpc: '2.0', id: 2, method: 'fs/read_text_file' });
  turn.receive(update);
  return personalMethod({ authMethods: [{ id: 'oauth-personal' }] }) === 'oauth-personal'
    && result.length === 1 && result[0].text === 'Example' && rejected?.[0]?.error?.code === -32601
    && rejected[1].method === 'session/cancel';
}

// Fixed in-memory examples only. No renderer-supplied input or external transport.
async function offlineCheck() {
  const [responses, acp] = await Promise.allSettled([checkResponses(), Promise.resolve().then(checkAcp)]);
  return { responses: responses.status === 'fulfilled' && responses.value === true,
    acp: acp.status === 'fulfilled' && acp.value === true };
}

module.exports = { offlineCheck };
