'use strict';

const { createCompletion, visibleModels } = require('./responses.cjs');

// Main-process lifetime only. A grant supplies its own transport; there is no
// default account, client discovery, credential cache or API-key fallback.
function createSession() {
  let pending;
  let grant;
  const running = new Map();
  function disconnect() {
    pending?.abort();
    pending = undefined;
    for (const controller of running.values()) controller.abort();
    running.clear();
    const old = grant;
    grant = undefined;
    old?.close();
  }

  async function connect(authorize) {
    disconnect();
    const controller = pending = new AbortController();
    try {
      const result = await authorize(controller.signal);
      const models = visibleModels(result);
      if (controller.signal.aborted || !models.length) {
        result.close();
        controller.signal.throwIfAborted();
        throw new Error('no_entitlement');
      }
      grant = { models, transport: result.transport, close: () => result.close() };
      return models.map(m => ({ ...m }));
    } finally {
      if (pending === controller) pending = undefined;
    }
  }

  async function run(id, model, messages, options = {}) {
    if (!grant?.models.some(m => m.model === model)) throw new Error('not_connected');
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(id) || running.has(id) || running.size >= 4)
      throw new Error('invalid_request');
    const controller = new AbortController();
    running.set(id, controller);
    const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    try {
      const complete = createCompletion(model, grant.transport);
      return await complete(messages, { ...options, signal });
    } catch (error) {
      signal.throwIfAborted();
      if (error.message === 'authorization_required') disconnect();
      throw error;
    } finally {
      if (running.get(id) === controller) running.delete(id);
    }
  }
  return { connect, disconnect, run, cancel(id) { running.get(id)?.abort(); } };
}

module.exports = { createSession };
