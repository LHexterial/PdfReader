// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import {
  buildSnapshotMatrix, createBidiClient, evaluate, renderReviewHtml, runVisualSnapshots,
} from '../design/phase19/tools/visual-snapshots.mjs';

const matrix = buildSnapshotMatrix();
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const dimensions = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;
const states = ['welcome', 'reader-default', 'more-menu', 'palette', 'settings-general', 'settings-reading',
  'inspector-notes-empty', 'focus-mode'];
const viewports = ['1440x900', '1280x800'];
const themes = ['light', 'sepia', 'dark'];

describe('Phase 19 visual snapshot manifest', () => {
  it('covers each W9 state once per theme and viewport, plus the four reader variants', () => {
    expect(matrix).toHaveLength(52);
    expect(new Set(matrix.map(({ id }) => id)).size).toBe(52);
    expect(new Set(matrix.map(({ file }) => file)).size).toBe(52);
    expect(matrix.every(({ file, id }) => file === `${id}.png`)).toBe(true);
    const base = matrix.filter(({ locale, motion }) => locale === 'en' && motion === 'system');
    expect(base.map((shot) => [shot.state, dimensions(shot), shot.theme].join('/')).sort())
      .toEqual(states.flatMap((state) => viewports.flatMap((viewport) => themes.map((theme) => `${state}/${viewport}/${theme}`))).sort());
    const variants = matrix.filter((shot) => !base.includes(shot));
    expect(variants.map((shot) => [shot.state, dimensions(shot), shot.theme, shot.locale, shot.motion].join('/')).sort())
      .toEqual(viewports.flatMap((viewport) => [
        `reader-default/${viewport}/light/zh-CN/system`,
        `reader-default/${viewport}/light/en/reduced`,
      ]).sort());
  });

  it('prints the 52-entry JSON manifest and exits successfully in dry-run mode', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await runVisualSnapshots(['--dry-run', '--out', 'unused-output', '--prev', 'unused-previous', '--url', 'http://127.0.0.1:1/']);
      expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify(matrix, null, 2));
    } finally {
      log.mockRestore();
    }
  });
});

describe('Phase 19 visual snapshot review', () => {
  it('groups a first run by state and viewport and exposes working filters', () => {
    const html = renderReviewHtml(matrix);
    expect(html).toMatch(/^<!doctype html>/i);
    const review = parse(html);
    expect(review.querySelectorAll('[data-state-group]')).toHaveLength(8);
    expect(review.querySelectorAll('[data-viewport-group]')).toHaveLength(16);
    expect(review.querySelectorAll('[data-snapshot] img')).toHaveLength(52);
    expect(review.querySelector('.comparison')).toBeNull();
    expect(review.querySelector('header p')?.textContent).toContain('First snapshot set');

    const filters = review.querySelectorAll<HTMLSelectElement>('[data-filter]');
    expect([...filters].map((filter) => filter.options.length)).toEqual([9, 3, 4]);
    const script = review.querySelector('script')?.textContent ?? '';
    new Function('document', script)(review);
    filters[0].value = 'reader-default';
    filters[1].value = '1280×800';
    filters[2].value = 'light';
    filters[2].dispatchEvent(new Event('change'));
    expect(review.querySelectorAll('[data-snapshot]:not([hidden])')).toHaveLength(3);
    expect(review.querySelectorAll('[data-state-group]:not([hidden])')).toHaveLength(1);
    expect(review.querySelectorAll('[data-viewport-group]:not([hidden])')).toHaveLength(1);
    expect(review.querySelector('#count')?.textContent).toBe('3 snapshots');
  });

  it('pairs matching previous images, escapes inputs and labels missing counterparts', () => {
    const shot = { ...matrix[0], file: 'screen "#?.png', state: 'name" onmouseover="bad()' };
    const title = 'Review <script>alert(1)</script> & more';
    const label = 'Past <set> & "date"';
    const review = parse(renderReviewHtml([shot, matrix[1]], {
      title, previous: { label, path: '../2026-12-08 #"old"', files: [shot.file] },
    }));
    expect(review.title).toBe(title);
    expect(review.querySelectorAll('script')).toHaveLength(1);
    expect(review.querySelectorAll('[onmouseover]')).toHaveLength(0);
    expect(review.querySelector('[data-snapshot]')?.getAttribute('data-state')).toBe(shot.state);
    const columns = review.querySelectorAll('.comparison .images');
    expect(columns).toHaveLength(2);
    expect([...columns[0].querySelectorAll('figcaption')].map((el) => el.textContent)).toEqual([`Previous · ${label}`, 'Current']);
    const imgs = columns[0].querySelectorAll('img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0].getAttribute('src')).toBe('./../2026-12-08%20%23%22old%22/screen%20%22%23%3F.png');
    expect(imgs[1].getAttribute('src')).toBe('./screen%20%22%23%3F.png');
    expect(imgs[0].getAttribute('alt')).toContain(shot.state);
    expect(columns[1].querySelector('.missing')?.textContent).toBe('No matching image in previous set.');
    expect(columns[1].querySelectorAll('img')).toHaveLength(1);
  });
});

class TestSocket extends EventTarget {
  sent: unknown[] = [];
  send(data: string) { this.sent.push(JSON.parse(data)); }
  reply(message: object) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}

describe('Phase 19 Firefox BiDi protocol helpers', () => {
  it('serializes commands, ignores events and resolves out-of-order replies by id', async () => {
    const socket = new TestSocket();
    const client = createBidiClient(socket);
    const session = client.send('session.new', { capabilities: {} });
    const status = client.send('session.status');
    expect(socket.sent).toEqual([
      { id: 1, method: 'session.new', params: { capabilities: {} } },
      { id: 2, method: 'session.status', params: {} },
    ]);
    socket.reply({ type: 'event', method: 'browsingContext.contextCreated' });
    socket.reply({ id: 2, type: 'success', result: { ready: true } });
    await expect(status).resolves.toEqual({ ready: true });
    socket.reply({ id: 1, type: 'success', result: { sessionId: 'firefox' } });
    await expect(session).resolves.toEqual({ sessionId: 'firefox' });
  });

  it('unwraps page results and reports both protocol errors and page exceptions', async () => {
    const socket = new TestSocket();
    const client = createBidiClient(socket);
    const width = evaluate(client, 'tab', 'innerWidth');
    expect(socket.sent).toEqual([{ id: 1, method: 'script.evaluate', params: {
      target: { context: 'tab' }, expression: 'innerWidth', awaitPromise: true, resultOwnership: 'none',
    } }]);
    socket.reply({ id: 1, type: 'success', result: { type: 'success', result: { type: 'number', value: 1440 } } });
    await expect(width).resolves.toBe(1440);

    const rejected = evaluate(client, 'closed-tab', 'innerWidth');
    socket.reply({ id: 2, type: 'error', error: 'no such frame', message: 'Tab closed' });
    await expect(rejected).rejects.toThrow('script.evaluate: no such frame: Tab closed');

    const exception = evaluate(client, 'tab', 'broken()');
    socket.reply({ id: 3, type: 'success', result: { type: 'exception', exceptionDetails: { text: 'ReferenceError' } } });
    await expect(exception).rejects.toThrow('Page script: ReferenceError');
  });

  it('rejects pending commands on timeout or disconnection', async () => {
    vi.useFakeTimers();
    try {
      const socket = new TestSocket();
      const client = createBidiClient(socket, 10);
      const late = expect(client.send('browsingContext.navigate')).rejects.toThrow('browsingContext.navigate: timed out');
      await vi.advanceTimersByTimeAsync(10);
      await late;
      const closed = client.send('browsingContext.captureScreenshot');
      socket.dispatchEvent(new Event('close'));
      await expect(closed).rejects.toThrow('browsingContext.captureScreenshot: WebDriver BiDi socket closed');
      await expect(client.send('session.status')).rejects.toThrow('WebDriver BiDi socket closed');
    } finally {
      vi.useRealTimers();
    }
  });
});
