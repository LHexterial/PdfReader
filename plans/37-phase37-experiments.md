# Phase 37 · Experiments: sealed HTML simulations

Revision 2 · [Overview](32-37-ai-workspace.md) · Six packages · Desktop only · **A separate decision after Phase 36**

## 1. What it does

When a plate can't show it (a pendulum with friction, a queue, a random walk), the AI can write a small self-contained page. The reader presses *Run experiment*. It runs in a sealed frame on the sheet, one at a time, and can be stopped, revised and kept.

It isn't a general code runner: one HTML text, no files, no network, no libraries, no access to the app or the paper. In the browser version, an experiment shows its description, its source and *Experiments run in the desktop app*.

## 2. Interface

- **Before running**: `spot-experiment`, one sentence on what it is, *Run experiment*. Never starts by itself, including after restoring or revising.
- **Running**: the frame at a fixed 16:10 space, with *Stop experiment*, *Restart* and *Show source*. Theme colours are passed in as CSS variables.
- **Stopped responding**: *The experiment stopped responding and was closed.* The rest of the sheet is untouched.
- Escape inside the frame returns focus to the sheet. A *Skip experiment* link comes before it.

## 3. Architecture

Every layer is required. In Electron 43 on Linux I tested the sandbox, both navigation guards, both WebRTC measures and ending the process; see the [results](../design/phase32/evidence/research.md). Not tested yet: the heartbeat, workers and fonts under the inner policy, and all layers together.

| Layer | What it stops |
| --- | --- |
| `<iframe sandbox="allow-scripts" srcdoc>`, no `allow-same-origin` | Storage, cookies, the app's page, popups, top navigation, forms |
| Policy inside the frame: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:` | Fetch, images, fonts, workers, nested frames, eval |
| The app's `frame-src 'none'` from Phase 32 | The frame sending data by navigating itself |
| `will-frame-navigate` guard in `main.cjs` | The same, a second time |
| `setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`, and the constructor removed before the experiment's code | WebRTC, which the policy does **not** stop |
| Heartbeat: a message every second. Three missed, and the main process ends that frame's process | Endless loops, which outlive the frame's removal |

- The kill request carries no process id from the page. The main process finds the frame itself and refuses to end the reader's own process.
- Messages from the frame: `ready`, `beat`, `height`. Checked by source window and shape. All other messages are ignored. Nothing from the frame is ever sent to the AI.
- *Run* and *Stop* are the reader's buttons. No sheet word and no AI tool can start an experiment, in any mode, including Full control.
- Source limit 60,000 characters.
- Code goes in `src/components/sheet/Experiment.tsx`. The existing `src/experiments/` is the PDF body-text lab and is unrelated.

## 4. Assets and motion

`spot-experiment` (exists), lucide `FlaskConical`, `Play`, `Square`. The frame fades in once ready.

## 5. Budgets

4 KB gzip in the app. One frame running at a time; starting another stops the first. Hidden for 30 s: stopped. A stuck experiment is closed within 5 s. The reader's frames stay under 20 ms while an experiment loops endlessly.

## 6. Work packages

| WP | Work | Check |
| --- | --- | --- |
| 0 | **Gate.** Run all layers together, add memory exhaustion, GPU load, many timers, a frame in the reader's own process, and repeated kills. Windows, macOS and Linux | Every row passes on all three, or the phase stops here |
| 1 | Main-process guard, kill switch, tests in the packaged app | Not only in development |
| 2 | Frame, heartbeat, run and stop | Attack corpus |
| 3 | Instructions, theme variables, 15 experiments with the owner's services | At least 12 of 15 useful, judged by the owner |
| 4 | Revise, keep, source, browser fallback | A kept experiment never runs on opening the notebook |
| 5 | Review by someone who didn't build it | Security review of the whole path |

## 7. Acceptance and tests

- Corpus: every attempt in the research table, plus `window.name`, `postMessage` floods, `srcdoc` nesting, CSS exfiltration, DNS prefetch, prerender, `beforeunload`, clipboard, downloads, full screen, pointer lock. A local server counts requests, and the count is 0.
- An endless loop is ended within 5 s, and the PDF scrolls throughout.
- Turning experiments off in settings removes *Run* everywhere.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| A flaw in Chromium's sandbox | Can't be excluded. Electron is kept current. Nothing runs without a press. One switch turns the feature off |
| A page asks the reader for a password | The frame is labelled *Experiment*, can't submit or send, and the sentence before *Run* says it is AI-written |
| Two frames share a process | WP0 tests it. Only one experiment runs at a time, and the main process refuses to end the reader's own process |
| Electron changes process handling | The tests run on every Electron upgrade |
| The gate fails | Phases 32–36 stand complete without it. Function plates cover most teaching needs |
