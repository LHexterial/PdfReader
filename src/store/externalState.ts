export function createExternalState<State extends object>(initialState: State) {
  let state = initialState;
  const listeners = new Set<() => void>();
  let pending: Promise<unknown> = Promise.resolve();

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    patch(change: Partial<State>) {
      state = { ...state, ...change };
      listeners.forEach((listener) => listener());
    },
    enqueue<Result>(work: () => Promise<Result>) {
      const result = pending.then(work);
      pending = result.catch(() => undefined);
      return result;
    },
  };
}
