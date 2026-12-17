// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { ReadingLog } from '../src/components/library/ReadingLog';
import type { ReadingSession } from '../src/types';

function log(count: number) {
  const anchor = document.body.appendChild(document.createElement('button'));
  const sessions = Array.from({ length: count }, (_, i): ReadingSession => ({
    id: String(i), documentId: 'doc', documentName: 'Test', startedAt: new Date(2026, 11, i + 1, 9, i).getTime(),
    endedAt: 0, activeSeconds: [30, 120, 3800][i % 3], pagesVisited: i % 2 + 1,
    finishedDocument: false, annotationsCreated: 0, wordsSaved: [],
  }));
  function Host() {
    const [open, setOpen] = useState(true);
    return open && <ReadingLog sessions={sessions} documentId="doc" anchor={anchor} onClose={() => setOpen(false)} />;
  }
  render(<Host />);
  return anchor;
}

afterEach(() => { cleanup(); document.body.replaceChildren(); });

it('orders sessions newest first and expands twenty rows with localized time, duration and pages', () => {
  log(21);
  const rows = screen.getAllByRole('listitem');
  expect(rows).toHaveLength(20);
  expect(rows[0]).toHaveTextContent(/Dec 21.*09:20.*1 h 3 min.*1 page$/);
  expect(rows[1]).toHaveTextContent(/2 min.*2 pages/);
  expect(rows[2]).toHaveTextContent('under a minute');
  fireEvent.click(screen.getByRole('button', { name: 'Show all 21' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(21);
  expect(screen.getByText('Reading sessions stay on this device')).toBeVisible();
});

it.each(['Escape', 'outside'])('closes the empty log on %s and restores focus', mode => {
  const anchor = log(0);
  expect(screen.getByText('No reading sessions on this device yet')).toBeVisible();
  const dialog = screen.getByRole('dialog', { name: 'Reading log' });
  if (mode === 'Escape') expect(fireEvent.keyDown(dialog, { key: mode })).toBe(false);
  else fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(anchor).toHaveFocus();
});
