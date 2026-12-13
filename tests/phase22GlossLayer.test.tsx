// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GlossLayer } from '../src/components/viewer/GlossLayer';
import { getDatabase } from '../src/core/storage/db';
import { resetGlossExposureForTests } from '../src/store/glossExposure';
import { useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import type { VocabEntry } from '../src/types';

const entries: VocabEntry[] = [
  {
    id: 'v-entropy', word: 'Entropy', normalized: 'entropy', summaryZh: '熵；系统中无序程度的量度',
    documentId: 'doc-1', pageNumber: 2, createdAt: 1, updatedAt: 1,
    rects: [
      { x: 0.125, y: 0.25, width: 0.1875, height: 0.03125 },
      { x: 0.0625, y: 0.3125, width: 0.125, height: 0.03125 },
    ],
  },
  {
    id: 'v-inertia', word: 'inertia', normalized: 'inertia', summaryZh: '惯性',
    documentId: 'doc-1', pageNumber: 2, createdAt: 2, updatedAt: 2,
    rects: [{ x: 0.625, y: 0.75, width: 0.125, height: 0.0625 }],
  },
];

beforeEach(async () => {
  localStorage.setItem('lexipdf-inline-gloss', 'true');
  resetGlossExposureForTests({
    entropy: { count: 6, lastCountedDay: '2026-01-01' },
    inertia: { count: 12, lastCountedDay: '2026-01-01' },
  });
  const db = await getDatabase();
  await db.clear('vocab');
  for (const entry of entries) await db.put('vocab', entry, entry.id);
});

afterEach(() => {
  cleanup();
  resetGlossExposureForTests();
  localStorage.removeItem('lexipdf-inline-gloss');
});

describe.each([false, true])('v0.12 saved spots with fading=%s', (fading) => {
  it.each([0, 90, 180, 270])('pins markup at %i°', async (rotation) => {
    let actions!: ReturnType<typeof useVocabActions>;
    function Probe() {
      actions = useVocabActions();
      return null;
    }

    const { container } = render(<VocabProvider>
      <Probe />
      <GlossLayer documentId="doc-1" pageNumber={2} rotation={rotation} fading={fading} />
    </VocabProvider>);
    await waitFor(() => expect(actions.getSnapshot().ready).toBe(true));
    act(() => actions.focus('v-entropy'));
    expect(container.innerHTML).toMatchSnapshot();
  });
});
