// Only provider calls need the desktop CORS bridge. Release the exact URL/method
// as soon as response headers arrive, including cancellation and failed requests.
export async function providerFetch(url: string, init: RequestInit) {
  const bridge = typeof window !== 'undefined' && window.lexipdfDesktop;
  if (!bridge || !bridge.beginProviderRequest) return fetch(url, init);
  const release = await bridge.beginProviderRequest(url, init.method ?? 'GET');
  try {
    return await fetch(url, { ...init, credentials: 'omit', redirect: 'error' });
  } finally {
    release();
  }
}
