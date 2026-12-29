# WP2 · Mermaid flowcharts

A closed Mermaid fence in an answer or notebook can now use the flowchart renderer. The reader keeps the original Markdown. The drawing and PNG use the app palette and disclose the colour change. The source view supports copying, and editable notebook drawings write back to their own fence. Native plate numbering stays independent.

The parser handles directed chains, labelled and dashed arrows, branches, joins, decisions and ends. It checks the 40-node and 60-edge limits before expanding grouped links. An incomplete fence stays code. If any statement is unsupported, the entire block stays available as source. In particular, an undirected line cannot be represented faithfully by a directed arrow. No Mermaid runtime or new dependency was added.

## Public examples

The [offline check](../../tools/mermaid-check.mjs) uses 20 examples from the [Mermaid flowchart documentation](https://mermaid.js.org/syntax/flowchart.html) and 10 training examples from [Flowchart2Mermaid](https://huggingface.co/datasets/MananSuri27/Flowchart2Mermaid), associated with [Follow the Flow](https://github.com/MananSuri27/FollowTheFlow). The research examples are dataset rows. They were not transcribed from paper figures. The selection covers both supported and unsupported syntax and does not estimate coverage in the wild.

| Source | Drawings | Whole blocks kept as code | Reasons for fallback |
| --- | ---: | ---: | --- |
| Documentation | 16 | 4 | Cylinder, undirected line, decorated arrows, subgraphs |
| Research dataset | 5 | 5 | Slanted input/output nodes |

All 175 arrows in the 21 drawings matched the expected ordered endpoints, labels and dashed flags after schema validation and layout at 420 px. Paths and angles were checked for nonfinite values. Nine blocks returned no graph. The script selects examples by index, so review the inputs if the public pages change.

```sh
curl -fsSL 'https://mermaid.js.org/syntax/flowchart.html' -o /tmp/wp2flow.html
curl -fsSL 'https://datasets-server.huggingface.co/first-rows?dataset=MananSuri27%2FFlowchart2Mermaid&config=default&split=train' -o /tmp/wp2rows.json
node design/phase35/tools/mermaid-check.mjs /tmp/wp2flow.html /tmp/wp2rows.json
```

## Production checks

- All 30 cases in `tests/phase35Mermaid.test.tsx` passed. The full suite (`npx vitest run --maxWorkers=8`) passed 4,330 tests in 303 files with two skips.

- TypeScript and the production build passed. Startup stayed at 766,416 B. Layout including Dagre was 17.03 kB gzip and drawing was 0.73 kB. The shared lazy Plate entry grew from about 4.1 to 5.60 kB gzip. Together the flow chunks and entry increase total about 19.3 kB, below 22 kB. Flow CSS adds 0.50 kB.
- Electron 43 used the WP1 generated PDF and a local simulated answer with a styled flowchart followed by a sequence diagram. In both languages the source toggle preserved the style command and the image download completed. No live model requests were made.

| Theme | English | Chinese |
| --- | --- | --- |
| Light | [View](mermaid--light--en.png) | [查看](mermaid--light--zh-CN.png) |
| Sepia | [View](mermaid--sepia--en.png) | [查看](mermaid--sepia--zh-CN.png) |
| Dark | [View](mermaid--dark--en.png) | [查看](mermaid--dark--zh-CN.png) |
