// Run from the repository root with node design/phase35/tools/flow-bench.mjs.
import { createServer } from 'vite';

const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false } });
try {
  const { flowLayout } = await server.ssrLoadModule('/src/core/plates/flow.ts');
  const { readPlate } = await server.ssrLoadModule('/src/core/plates/schema.ts');
  const nodes = Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, label: 'Step ' + i }));
  for (const span of [4, 12]) {
    const edges = Array.from({ length: 60 }, (_, i) => ({
      from: 'n' + (i % 39), to: 'n' + (i % 39 + (i < 39 ? 1 : span)),
    }));
    const { plate } = readPlate(JSON.stringify({ v: 1, type: 'flow', title: 'Method', nodes, edges }));
    const [first, ...warm] = Array.from({ length: 21 }, () => {
      const start = performance.now();
      flowLayout(plate, 420);
      return performance.now() - start;
    });
    warm.sort((a, b) => a - b);
    console.log({ span, first, median: (warm[9] + warm[10]) / 2, max: warm[19] });
  }
} finally {
  await server.close();
}
