import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCorsFetchBridge, type CapacitorHttpLike } from '../src/bridge/corsFetchBridge';

let originalFetch: typeof fetch;
let cleanup: (() => void) | undefined;

beforeEach(() => {
  originalFetch = window.fetch;
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  window.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('corsFetchBridge', () => {
  it('passes same-origin, relative, and blob requests directly to native fetch', async () => {
    const nativeFetch = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = { request: vi.fn() };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    await window.fetch('./assets/app.js');
    await window.fetch('https://localhost/pdf-assets/cmaps/test.bcmap');
    await window.fetch('blob:https://localhost/123');

    expect(nativeFetch).toHaveBeenCalledTimes(3);
    expect(http.request).not.toHaveBeenCalled();
  });

  it.each([
    'https://localhost/assets/pdf.renderer.min-test.mjs',
    'https://localhost/assets/pdf.worker.min-test.mjs',
  ])('passes the local PDF bundle %s directly to native fetch', async (url) => {
    const response = new Response('bundle');
    const nativeFetch = vi.fn().mockResolvedValue(response);
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = { request: vi.fn() };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    expect(await window.fetch(url)).toBe(response);
    expect(nativeFetch).toHaveBeenCalledExactlyOnceWith(url, undefined);
    expect(http.request).not.toHaveBeenCalled();
  });

  it('routes cross-origin WebDAV OPTIONS with Authorization and PROPFIND directly to CapacitorHttp and handles 204', async () => {
    const nativeFetch = vi.fn();
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = {
      request: vi.fn().mockResolvedValue({
        status: 204,
        headers: { DAV: '1, 2' },
        data: '',
        url: 'https://dav.jianguoyun.com/dav/lexipdf.json',
      }),
    };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    const optionsRes = await window.fetch('https://dav.jianguoyun.com/dav/lexipdf.json', {
      method: 'OPTIONS',
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
      redirect: 'error',
    });
    expect(optionsRes.status).toBe(204);
    expect(optionsRes.headers.get('DAV')).toBe('1, 2');
    expect(nativeFetch).not.toHaveBeenCalled();
    expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
      method: 'OPTIONS',
      disableRedirects: true,
    }));

    const propfindRes = await window.fetch('https://dav.jianguoyun.com/dav/', {
      method: 'PROPFIND',
    });
    expect(propfindRes.status).toBe(204);
    expect(http.request).toHaveBeenCalledTimes(2);
  });

  it('preserves native ReadableStream for CORS-enabled AI SSE requests', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'));
        controller.close();
      },
    });
    const nativeResponse = new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
    const nativeFetch = vi.fn().mockResolvedValue(nativeResponse);
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = { request: vi.fn() };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    const res = await window.fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-test' },
      body: JSON.stringify({ model: 'gpt-4o-mini', stream: true, messages: [] }),
    });

    expect(res).toBe(nativeResponse);
    expect(http.request).not.toHaveBeenCalled();
  });

  it('falls back to CapacitorHttp when cross-origin fetch throws CORS TypeError and caches non-streaming origin', async () => {
    const nativeFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = {
      request: vi.fn().mockResolvedValue({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        data: { ok: true },
        url: 'https://dav.example.com/file.json',
      }),
    };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    const first = await window.fetch('https://dav.example.com/file.json', { method: 'GET' });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(http.request).toHaveBeenCalledTimes(1);

    // Second non-streaming call to the same origin skips failing native fetch.
    const second = await window.fetch('https://dav.example.com/file.json', { method: 'PUT', body: '{}' });
    expect(second.status).toBe(200);
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(http.request).toHaveBeenCalledTimes(2);
  });

  it('rejects 3xx responses when redirect is error to prevent credential leakage', async () => {
    const nativeFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = {
      request: vi.fn().mockResolvedValue({
        status: 302,
        headers: { Location: 'https://evil.example/steal' },
        data: '',
        url: 'https://dav.example.com/sync',
      }),
    };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    await expect(window.fetch('https://dav.example.com/sync', {
      method: 'GET',
      redirect: 'error',
    })).rejects.toBeInstanceOf(TypeError);
    expect(http.request).toHaveBeenCalledWith(expect.objectContaining({ disableRedirects: true }));
  });

  it('does not retry via CapacitorHttp when AbortSignal is aborted', async () => {
    const controller = new AbortController();
    const nativeFetch = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new TypeError('Aborted');
    });
    window.fetch = nativeFetch;
    const http: CapacitorHttpLike = { request: vi.fn() };

    cleanup = installCorsFetchBridge({ http, origin: 'https://localhost' });

    await expect(window.fetch('https://api.example.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
    })).rejects.toThrow();
    expect(http.request).not.toHaveBeenCalled();
  });
});
