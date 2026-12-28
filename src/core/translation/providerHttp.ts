import { providerFetch } from '../../platform/providerFetch';
export async function withTimeout<T>(
  parent: AbortSignal | undefined,
  milliseconds: number | { first: number; silence: number },
  request: (signal: AbortSignal, touch: () => void) => Promise<T>,
) {
  parent?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(parent?.reason);
  const expire = () => controller.abort(new DOMException('The provider timed out.', 'TimeoutError'));
  let timer = setTimeout(expire, typeof milliseconds === 'number' ? milliseconds : milliseconds.first);
  let active = true;
  const touch = () => {
    if (!active || controller.signal.aborted || typeof milliseconds === 'number') return;
    clearTimeout(timer);
    timer = setTimeout(expire, milliseconds.silence);
  };
  parent?.addEventListener('abort', abort, { once: true });
  let onAbort: () => void = () => {};
  try {
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    return await Promise.race([cancelled, request(controller.signal, touch)]);
  } finally {
    active = false;
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', onAbort);
  }
}

export async function fetchJson(url: string, init: RequestInit) {
  const response = await providerFetch(url, init);
  if (!response.ok) throw new Error(`The provider returned HTTP ${response.status}.`);
  return response.json() as Promise<unknown>;
}

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function nonempty(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function strings(value: unknown) {
  return list(value).flatMap((item) => nonempty(item) ?? []);
}

export function audioAddress(value: unknown) {
  const address = nonempty(value);
  if (!address) return;
  try {
    const url = new URL(address.startsWith('//') ? `https:${address}` : address);
    // The security policy plays media over https only. Speech takes over if the host has no secure copy.
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol === 'https:') return url.href;
  } catch {
    // Some entries have no recording.
  }
}
