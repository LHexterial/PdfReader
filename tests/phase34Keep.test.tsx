// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ChatPanel from '../src/components/assistant/ChatPanel';
import { NotebookButton } from '../src/components/notebook/NotebookButton';
import { BlockList } from '../src/components/notebook/BlockList';
import { chatPositions, createChatSession, withChatPositions } from '../src/store/chatSession';
import { plateExamples } from '../src/core/plates/instructions';
import { readPlate } from '../src/core/plates/schema';
import { drawImage } from '../src/core/plates/image';
import { layout } from '../src/core/plates/geometry';
import { showQuestion } from '../src/components/translation/showMe';
import { platesIn } from '../src/core/sheet/fences';
import { citePages } from '../src/core/sheet/cites';
import { markdownBlocks } from '../src/core/assistant/setText';
import { book, restoreNotebook } from '../src/core/notebook/storage';
import { renderPages } from '../src/core/notebook/export';
import { visible } from '../src/core/notebook/model';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { serializeSyncSnapshot } from '../src/core/sync/types';

const ai = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'mock', apiKey: '', visionModel: '' };
const doc = (id: string) => ({ id, name: id + '.pdf', numPages: 8, lastPage: 5, lastOpenedAt: 1, size: 100 });
const selection = { page: 5, text: 'Selected words', selection: [{ x: .2, y: .1, width: .5, height: .1 }] };
const actions = { chats: new Map(), getSnapshot: () => ({ settings: { ai } }) };
const reader = { getOpenedDocument: () => ({ docMeta: doc('A'), instance: 1 }),
  getReaderState: () => ({ tabs: [], preferences: {}, currentPage: 5 }) };
vi.mock('../src/store/useTranslationStore', () => ({
  useTranslationActions: () => actions, useTranslationState: () => ({ settings: { ai }, settingsReady: true }),
}));
vi.mock('../src/store/useReaderStore', async original => ({ ...await original<object>(), useReaderActions: () => reader }));
vi.mock('../src/store/useAnnotationStore', () => ({ useAnnotationActions: () => actions }));
vi.mock('../src/components/assistant/ProposalCard', () => ({ ProposalCard: () => null }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); actions.chats.clear(); });

it.each([
  { allowed: true, draft: '', sends: true },
  { allowed: false, draft: '', sends: false },
  { allowed: true, draft: 'My own question', sends: false },
])('consumes Show me once with permission $allowed and draft "$draft"', async ({ allowed, draft, sends }) => {
  const service = vi.fn(async () => Response.json({ choices: [{ message: { content: 'Done' }, finish_reason: 'stop' }] }));
  vi.stubGlobal('fetch', service);
  const chat = createChatSession('A');
  await chat.loaded;
  actions.chats.set('A', chat);
  if (allowed) chat.allow();
  chat.setDraft(draft);
  chat.attach(selection);
  chat.ask('figure');
  const { container } = render(<StrictMode><ChatPanel documentId="A" /></StrictMode>);
  await waitFor(() => expect(chat.getSnapshot().asked).toBeUndefined());
  const field = container.querySelector('.chat-composer textarea')!;
  expect(container.querySelector('.chat-consent')).toBeNull();
  expect(chat.getSnapshot().allowed).toBe(allowed);
  if (sends) {
    await waitFor(() => expect(chat.getSnapshot().turns[0]?.state).toBe('complete'));
    expect(chat.getSnapshot().turns).toMatchObject([{ question: showQuestion.en, attachment: selection }]);
    expect(field).toHaveValue('');
  } else {
    expect(field).toHaveValue(draft || showQuestion.en);
    expect(field).toHaveFocus();
    expect(chat.getSnapshot().attachment).toEqual(selection);
  }
  expect(service).toHaveBeenCalledTimes(sends ? 1 : 0);
});

const source = JSON.stringify({ ...plateExamples.function, origin: 'paper', cites: ['s1'] });
const fence = '```plate\n' + source + '\n```';
it('keeps moved drawings offline and resolves page 5 of each paper after backup, restore and sync', async () => {
  const service = vi.fn();
  vi.stubGlobal('fetch', service);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  await restoreNotebook([], true);
  for (const id of ['one', 'two']) {
    const sources = [selection];
    chatPositions(id, 0, { n: 50 });
    const answer = citePages(withChatPositions(id, fence), sources);
    const view = render(<NotebookButton doc={doc(id)} turn={{ messageId: id, question: 'Draw', answer, sources, state: 'complete' }} />);
    fireEvent.click(screen.getByText('Add to notebook'));
    await screen.findByText('Show in notebook');
    view.unmount();
  }
  const backup = await createWorkspaceBackup();
  const snapshot = serializeSyncSnapshot(backup);
  await restoreNotebook([], true);
  await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(backup)));
  const restored = book.getSnapshot().pages;
  expect(restored).toHaveLength(2);
  await restoreNotebook([], true);
  await applyWorkspaceSync(parseWorkspaceBackup(snapshot), Date.now());
  const synced = book.getSnapshot().pages;
  expect(synced).toHaveLength(2);
  for (const page of [...restored, ...synced]) {
    const items = visible(page);
    const [entry] = items;
    const text = renderPages([page], 'markdown', [], [])[0].text;
    expect(platesIn(text)).toEqual([expect.objectContaining({ closed: true, source: platesIn(entry.text)[0].source })]);
    expect(JSON.parse(platesIn(text)[0].source)).toMatchObject({ cites: ['p. 5'], params: [{ value: 12, at: 50 }] });
    // An unrecognised fence name takes the generic code branch used before Phase 34.
    expect(markdownBlocks(entry.text.replace('```plate', '```unknown'))).toMatchObject([{ kind: 'code', text: platesIn(entry.text)[0].source }]);
    const jump = vi.fn();
    const view = render(<BlockList items={items} onType={vi.fn()} onFocus={vi.fn()} onChange={vi.fn()} onJump={jump} />);
    expect(await screen.findByLabelText('sample size')).toHaveValue('50');
    fireEvent.click(view.container.querySelector('.plate-from .page-cite')!);
    expect(jump).toHaveBeenCalledWith(expect.objectContaining({ documentId: page.documentId, page: 5 }));
    view.unmount();
  }
  expect(service).not.toHaveBeenCalled();
});

function captureCanvas() {
  const paths: string[] = [], labels: string[] = [];
  vi.stubGlobal('Path2D', class { constructor(d: string) { paths.push(d); } });
  const context = new Proxy({ fillText: (s: string) => labels.push(s) }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  return { paths, labels, canvas };
}

it('prints the current paths, values, key and provenance at 1440px', () => {
  const { paths, labels, canvas } = captureCanvas();
  const plate = readPlate(source, [selection]).plate!;
  const words = { missing: 'Not reported' };
  drawImage(plate, { canvas, positions: { n: 50 }, words, foot: 'Drawn by AI from p. 5', inks: {} });
  expect(canvas.width).toBe(1440);
  expect(labels).toEqual(expect.arrayContaining([plate.title, 'sample size 50', 'true effect', 'no effect', 'Drawn by AI from p. 5']));
  const scene = layout(plate, 656);
  for (const mark of scene.marks) {
    expect(paths).toContain(scene.curve!(mark.i, { n: 50 }));
    expect(paths).not.toContain(mark.d);
  }
});

it('uses the moved position when sharing, handles cancellation, and announces failure or success', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const { StudyResponse } = await import('../src/components/translation/StudyResult');
  const image = await import('../src/core/plates/image');
  const downloads = await import('../src/utils/download');
  const blob = new Blob(['png'], { type: 'image/png' });
  const encode = vi.spyOn(image, 'plateImage').mockResolvedValue(blob);
  const share = vi.spyOn(downloads, 'shareOrDownloadFile').mockResolvedValueOnce('cancelled')
    .mockRejectedValueOnce(new Error('disk')).mockResolvedValueOnce('downloaded');
  const figure = JSON.stringify({ ...plateExamples.function, title: 'Example.pdf' });
  render(<StudyResponse content={'```plate\n' + figure + '\n```'} />);
  const slider = await screen.findByLabelText('sample size');
  fireEvent.input(slider, { target: { value: '50' } });
  fireEvent.change(slider);
  const save = screen.getByLabelText('Save as image');
  fireEvent.click(save);
  await waitFor(() => expect(save).toBeEnabled());
  expect(encode).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ positions: { n: 50 } }));
  expect(share).toHaveBeenCalledWith('Example.png', blob, 'image/png');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByLabelText('Image saved')).toBeNull();
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('The image couldn’t be saved');
  fireEvent.click(save);
  expect(await screen.findByLabelText('Image saved')).toBeEnabled();
  expect(screen.getByText('Image saved')).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('renders markup as text at the source limit and draws literal strings on canvas', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const { StudyResponse } = await import('../src/components/translation/StudyResult');
  const title = '<img src=x>', caption = '<script>x()</script>', label = '<b>effect</b>';
  const figure = { ...plateExamples.function, title, caption,
    curves: plateExamples.function.curves.map((curve, i) => i ? curve : { ...curve, label }) };
  const raw = JSON.stringify(figure).padEnd(16_000);
  const plate = readPlate(raw).plate!;
  expect(readPlate(raw + ' ').problems).toBeDefined();
  const { container } = render(<StudyResponse content={'```plate\n' + raw + '\n```'} />);
  const node = await screen.findByRole('figure', { name: title });
  expect(node).toHaveTextContent(label);
  expect(node).toHaveTextContent(caption);
  expect(container.querySelector('img, script, .plate-key b')).toBeNull();
  const { labels, canvas } = captureCanvas();
  drawImage(plate, { canvas, words: { missing: 'Not reported' }, foot: 'Illustration', inks: {} });
  expect(labels).toEqual(expect.arrayContaining([title, label, caption]));
});
