# WP1 · Flowchart plates

The reader now validates v1 flow plates, lays them out using Dagre on first use and draws its own SVG. Nodes resolve references against supplied excerpts. Clicking a cited node or pressing Enter or Space opens its first resolved source. The footer includes cited pages. The same geometry drives PNG export.

The two examples come from the [Phase 32 board](../../../phase32/mockups/board.js). The second was converted to flow JSON using the reference converter before the mock served it. Reader-side Mermaid parsing remains WP2. No live provider was used.

## Checks

- `npx vitest run tests/phase35Flow.test.tsx` covers one node, the 40-node / 60-edge limit, invalid endpoints, duplicate IDs, disconnected components, parallel self-loops, long Chinese labels, the 520px direction switch, diamond intersections and source activation.
- `node design/phase35/tools/flow-bench.mjs` measured a 40-step chain with 21 additional edges in Node using the application module. Over 20 warm layouts, the four-step links took 9.2 ms median and 14.7 ms maximum. Twelve-step links took 19.1 ms median and 21.7 ms maximum. The first invocation of each took 18.9 and 19.0 ms. Both fixtures met 30 ms on this machine. Browser paint is excluded.
- `npm run build` measured 17.01 kB gzip for layout including Dagre and 0.73 kB for the React drawing, below 22 kB combined. CSS added 0.50 kB gzip. Startup remained 766,416 B.
- Electron 43, production build, generated paper from `node design/phase30/tools/make-papers.mjs /tmp/p35paper` and a temporary variant of the Phase 34 loopback harness. Both languages rendered ten nodes and exported a PNG. No excerpts were supplied in this run, so the footer labels the figures as illustrations. The initial Chinese question mark wrapped alone. The final build keeps it with the last word.
- The first full run caught an omitted Dagre credit. Added the About entry and included the shared MIT notice for Dagre and Graphlib in the distribution.
- Final TypeScript and build checks passed. The full suite passed 4,300 tests across 302 files, with two skips, using eight workers.

| Theme | English | Chinese |
| --- | --- | --- |
| Light | [View](flows--light--en.png) | [查看](flows--light--zh-CN.png) |
| Sepia | [View](flows--sepia--en.png) | [查看](flows--sepia--zh-CN.png) |
| Dark | [View](flows--dark--en.png) | [查看](flows--dark--zh-CN.png) |

## Remaining work

WP2 adds Mermaid ingestion. SVG support, the accessible outline, arrow-key navigation, enlargement, node motion on revision and the final review remain in WP3–WP6. Real-model tests require separate approval.
