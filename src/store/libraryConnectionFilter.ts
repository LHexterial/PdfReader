import { createExternalState } from './externalState';

export interface ConnectionFilter {
  documentId: string;
  title: string;
  related: ReadonlySet<string>;
}

const state = createExternalState<{ filter?: ConnectionFilter }>({});
export const libraryConnectionFilter = {
  subscribe: state.subscribe,
  getSnapshot: () => state.getSnapshot().filter,
  set: (filter: ConnectionFilter) => state.patch({ filter }),
  clear: () => state.patch({ filter: undefined }),
};
