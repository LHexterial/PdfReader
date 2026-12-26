import { providerFetch } from './providerFetch';
// Browser transport for sync. A native shell can implement this contract with
// its HTTP plugin while the providers retain their URL and credential rules.
export type SyncFetch = (url: string, request?: RequestInit) => Promise<Response>;

export const syncFetch: SyncFetch = (url, request) => providerFetch(url, {
  ...request,
  credentials: 'omit',
  redirect: 'error',
  cache: 'no-store',
});
