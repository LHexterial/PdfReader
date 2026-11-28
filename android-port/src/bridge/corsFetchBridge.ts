import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { HttpOptions, HttpResponse } from '@capacitor/core';

const NO_BODY_STATUSES = new Set([101, 204, 205, 304]);
const WEBDAV_METHODS = new Set(['PROPFIND', 'MKCOL', 'PROPPATCH', 'MOVE', 'COPY']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const LOCAL_SCHEMES = new Set(['capacitor:', 'blob:', 'data:', 'file:', 'about:']);

export interface CapacitorHttpLike {
  request(options: HttpOptions): Promise<HttpResponse>;
}

export interface CorsFetchBridgeOptions {
  http?: CapacitorHttpLike;
  targetWindow?: Window;
  origin?: string;
}

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAllowedNativeUrl(url: URL): boolean {
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
}

function collectHeaders(input: RequestInfo | URL, init?: RequestInit): Record<string, string> {
  const merged = new Headers(input instanceof Request ? input.headers : undefined);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => merged.set(key, value));
  }
  const result: Record<string, string> = {};
  merged.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const needle = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === needle);
}

function getHeader(headers: Record<string, string>, name: string): string {
  const needle = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === needle) return value;
  }
  return '';
}

function isStreamingHint(headers: Record<string, string>, bodyText?: string): boolean {
  if (/text\/event-stream/i.test(getHeader(headers, 'accept'))) return true;
  if (bodyText && /"stream"\s*:\s*true\b/.test(bodyText)) return true;
  return false;
}

async function readBodyAsText(input: RequestInfo | URL, init?: RequestInit): Promise<string | undefined> {
  const raw = init?.body;
  if (raw !== undefined && raw !== null) {
    if (typeof raw === 'string') return raw;
    if (raw instanceof URLSearchParams) return raw.toString();
    if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      return new TextDecoder().decode(raw);
    }
    if (raw instanceof Blob) return raw.text();
    return String(raw);
  }
  if (input instanceof Request && input.method !== 'GET' && input.method !== 'HEAD') {
    try {
      const text = await input.clone().text();
      return text || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function toWebResponse(nativeResponse: HttpResponse, redirectMode?: RequestRedirect): Response {
  const status = typeof nativeResponse.status === 'number' ? nativeResponse.status : 0;
  if (redirectMode === 'error' && status >= 300 && status < 400) {
    throw new TypeError('Failed to fetch: redirect is not allowed.');
  }

  const headers = new Headers();
  if (nativeResponse.headers && typeof nativeResponse.headers === 'object') {
    for (const [key, value] of Object.entries(nativeResponse.headers)) {
      if (!key || value === undefined || value === null) continue;
      try {
        headers.append(key, Array.isArray(value) ? value.join(', ') : String(value));
      } catch {
        // Ignore headers that are invalid in the Fetch Headers API.
      }
    }
  }

  if (NO_BODY_STATUSES.has(status)) {
    return new Response(null, { status, headers });
  }

  let body: string;
  if (typeof nativeResponse.data === 'string') {
    body = nativeResponse.data;
  } else if (nativeResponse.data === undefined || nativeResponse.data === null) {
    body = '';
  } else {
    body = JSON.stringify(nativeResponse.data);
  }
  return new Response(body, { status, headers });
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export function installCorsFetchBridge(options: CorsFetchBridgeOptions = {}): () => void {
  const targetWindow = options.targetWindow ?? window;
  const http = options.http ?? CapacitorHttp;
  const baseOrigin = options.origin ?? targetWindow.location.origin;
  const nativeFetch = targetWindow.fetch.bind(targetWindow);
  const nativeFallbackOrigins = new Set<string>();

  if (!options.http && !Capacitor.isNativePlatform()) {
    return () => undefined;
  }

  async function requestViaNative(
    url: URL,
    method: string,
    headers: Record<string, string>,
    bodyText: string | undefined,
    redirectMode: RequestRedirect | undefined,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    if (signal?.aborted) throw createAbortError(signal);
    const httpOptions: HttpOptions = {
      url: url.href,
      method,
      headers,
      responseType: 'text',
      ...(bodyText !== undefined ? { data: bodyText } : {}),
      ...(redirectMode === 'error' || redirectMode === 'manual' ? { disableRedirects: true } : {}),
    };
    const nativeResponse = await raceAbort(http.request(httpOptions), signal);
    return toWebResponse(nativeResponse, redirectMode);
  }

  const bridgedFetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, baseOrigin);
    } catch {
      return nativeFetch(input, init);
    }

    if (LOCAL_SCHEMES.has(parsed.protocol) || parsed.origin === baseOrigin || !isAllowedNativeUrl(parsed)) {
      return nativeFetch(input, init);
    }

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const redirectMode = init?.redirect ?? (input instanceof Request ? input.redirect : undefined);
    const headers = collectHeaders(input, init);
    const bodyText = await readBodyAsText(input, init);

    const streaming = isStreamingHint(headers, bodyText);
    const forceNative = WEBDAV_METHODS.has(method)
      || (method === 'OPTIONS' && hasHeader(headers, 'authorization'))
      || (!streaming && nativeFallbackOrigins.has(parsed.origin));

    if (forceNative) {
      return requestViaNative(parsed, method, headers, bodyText, redirectMode, signal);
    }

    try {
      return await nativeFetch(input, init);
    } catch (error) {
      if (signal?.aborted || !(error instanceof TypeError)) {
        throw error;
      }
      const response = await requestViaNative(parsed, method, headers, bodyText, redirectMode, signal);
      if (!streaming) nativeFallbackOrigins.add(parsed.origin);
      return response;
    }
  };

  targetWindow.fetch = bridgedFetch;
  return () => {
    if (targetWindow.fetch === bridgedFetch) {
      targetWindow.fetch = nativeFetch;
    }
  };
}
