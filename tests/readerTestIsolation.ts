import { readerStorage } from '../src/core/storage/db';

/**
 * Helpers that keep App-level tests independent of one another under full-suite load.
 *
 * Unmounting the App flushes its pending preferences and progress onto the reader's write queue. Those writes are
 * correct, but they can land after the next test's `beforeEach` has cleared IndexedDB and stored its own
 * preferences, so the next test would read the previous test's panels or zoom. Counting the calls in flight lets
 * `afterEach` wait until the queue has drained instead of sleeping for a guessed number of milliseconds.
 */
let inFlight = 0;
const storage = readerStorage as unknown as Record<string, unknown>;
for (const [name, method] of Object.entries(storage)) {
  if (typeof method !== 'function') continue;
  storage[name] = function tracked(this: unknown, ...args: unknown[]) {
    const result = (method as (...values: unknown[]) => unknown).apply(this, args);
    if (!(result instanceof Promise)) return result;
    inFlight++;
    return result.finally(() => { inFlight--; });
  };
}

/** Resolves once no reader storage call has been in flight for two macrotask turns. Call it after `cleanup()`. */
export async function settleReaderStorage(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  // A queued write starts in a microtask after the previous one settles, so an idle macrotask boundary means the
  // queue is empty; the second turn covers a write scheduled by the last one's completion.
  for (let idle = 0; idle < 2;) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    idle = inFlight === 0 ? idle + 1 : 0;
    if (Date.now() > deadline) throw new Error(`Reader storage still had ${inFlight} call(s) in flight after ${timeoutMs}ms`);
  }
}

/**
 * Loads the chunks the App imports lazily around an open document: the pane shell and viewer, the panels, the
 * selection and annotation popovers, the mobile bar, the command palette, Settings with every pane, and the
 * reading cards and controls. The first import in a test file compiles each graph, which under full-suite load can
 * outlast a `findBy*` timeout, and a chunk that is still compiling misses events such as `selectionchange`.
 * Preloading them all at the end of `beforeEach` keeps that one-off cost out of the assertions, while the modules
 * still first evaluate under the stubs the test installs.
 */
export async function preloadReaderWorkspace() {
  const [{ preloadPdfViewer }] = await Promise.all([
    import('../src/components/viewer/SplitWorkspace'),
    import('../src/components/layout/LeftSidebar'),
    import('../src/components/layout/RightInspector'),
    import('../src/components/translation/SelectionPopover'),
    import('../src/components/annotations/AnnotationPopover'),
    import('../src/components/layout/MobileBottomBar'),
    import('../src/components/layout/CommandPalette'),
    import('../src/components/layout/SettingsDialog'),
    import('../src/components/layout/AmbienceSettingsPanel'),
    // The other Settings panes, the reading cards and the remaining chrome App mounts lazily, so a test that
    // opens any of them does not pay a cold compile inside its findBy budget.
    import('../src/components/translation/TranslationSettingsModal'),
    import('../src/components/layout/WorkspaceBackupModal'),
    import('../src/components/layout/ShortcutsModal'),
    import('../src/components/layout/VocabularySettings'),
    import('../src/components/layout/AboutPane'),
    import('../src/components/layout/PaperOverview'),
    import('../src/components/layout/FocusSearchBar'),
    import('../src/components/layout/BufferListPopover'),
    import('../src/components/annotations/ToolbarCustomizeTray'),
    import('../src/components/reading/SessionEndCard'),
    import('../src/components/reading/EyeRestCard'),
    import('../src/components/reading/AutoScrollControl'),
    import('../src/components/viewer/SkimChip'),
  ]);
  await preloadPdfViewer();
}
