# Research · libraries and isolation

Measured 2026-12-28 on this machine. Sizes are minified with rolldown, then gzip -9.

## Libraries

| Library | gzip | Licence | Verdict |
| --- | --- | --- | --- |
| d3-shape | 3.4 KB | ISC | **Use** for curves, areas and stacks |
| d3-scale + d3-shape | 13.7 KB | ISC | **Use**, inside the plate chunk: log scales and good ticks |
| @dagrejs/dagre | 16.2 KB | MIT | **Use** for layout of flowcharts and concept maps. We draw the result |
| expr-eval-fork | 8.2 KB | MIT | Skip. The reference evaluator is 1.1 KB, does less, and is tested |
| DOMPurify | 13.1 KB | MPL-2.0 or Apache-2.0 | Skip unless the SVG allowlist in Phase 35 fails its test |
| micromark + gfm-table | 14.2 KB | MIT | Skip. Extending the present parser keeps citations and incremental blocks |
| marked (lexer) | 20.3 KB | MIT | Skip, same reason |
| markdown-it | 41.2 KB | MIT | Skip, same reason |
| uPlot | 21.8 KB | MIT | Skip. Canvas: no theming by token, no linked words, no per-line access |
| Chart.js | 74.7 KB | MIT | Skip, same reason and size |
| Observable Plot | 90.7 KB | ISC | Skip: size, and its own look |
| Mermaid | at least 137.6 KB for one flowchart, 981 KB for everything | MIT | Skip. We read a flowchart subset (0.9 KB) and draw it ourselves |

*Correction: an earlier answer gave Mermaid as 937 KB. That is the all-in-one file. Loaded in parts, one flowchart needs at least 137.6 KB.*

Reference modules: formulas 1.1 KB, plate format 3.2 KB (includes formulas), reply stream 0.9 KB, Mermaid subset 0.9 KB. A 26,700-character reply in 8-character chunks parsed in 0.9 ms in total. A 241-point curve took 0.009 ms. Node on this machine; a browser on a slow laptop will be slower.

## Isolation of AI-written HTML

Electron 43, hidden window, settings like the app's. The frame is `<iframe sandbox="allow-scripts" srcdoc>` with an inner `default-src 'none'` policy.

| Attempt from inside the frame | Result |
| --- | --- |
| Storage, the parent page, popups, fetch, images, top navigation, eval | Blocked |
| Navigating itself to another address with data in it | **Leaked**, unless the app has `frame-src 'none'` or cancels sub-frame navigation. Either one stopped it |
| WebRTC | **Leaked** UDP packets. CSP `webrtc 'block'` did not stop it |
| WebRTC with `disable_non_proxied_udp` set on the window | 0 packets |
| WebRTC with the constructor deleted before the experiment's code runs | 0 packets; a child frame couldn't get it back |
| A 1.5 s busy loop | The app stalled 5–6 ms. Separate process |
| An endless loop, then removing the frame | **The process kept running**, still alive 9 s later. Killing it by process id from the main process worked, and the app carried on |

So an experiment needs all of: sandbox, inner policy, app policy, navigation guard, WebRTC off twice, and a kill switch in the main process.

**Not tested:** Firefox, Safari, phones, memory exhaustion, GPU use, or a deliberate sandbox escape. A web page can't kill a frame's process, so the browser version has no answer to an endless loop. That is why experiments are desktop-only.
