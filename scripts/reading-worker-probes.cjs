// Benchmark server only. Patch the installed, readable legacy modules in
// memory. Neither node_modules nor the production bundle is modified.
const { readFileSync } = require('node:fs');

function replaceOnce(source, anchor, replacement) {
  const pos = source.indexOf(anchor);
  if (pos === -1 || source.indexOf(anchor, pos+1) !== -1) {
    throw Error('Unexpected PDF.js worker layout at '+anchor.slice(0,60));
  }
  return source.slice(0,pos)+replacement+source.slice(pos+anchor.length);
}

const preamble = `
const readingChannel = new BroadcastChannel('pdf-reading-profile');
const readingTime = () => performance.timeOrigin + performance.now();
`;

function parser(source) {
  const start = 'const task = new WorkerTask(`GetOperatorList: page ${pageIndex}`);';
  const render = 'handler.send("StartRenderPage", {';
  const end = 'pageProxyId\n        }).then(() => {\n          sink.close();';
  source = replaceOnce(source,start,start+'\n        task.readingStart = readingTime();');
  source = replaceOnce(source,render,'task.readingReady = readingTime();\n      '+render);
  source = replaceOnce(source,end,end+`
          readingChannel.postMessage({type:'parse', listOnly:!!(intent & RenderingIntentFlag.OPLIST), proxy:pageProxyId, page:pageIndex+1,
            start:task.readingStart, ready:task.readingReady, end:readingTime()});`);
  return preamble+source;
}

function renderer(source) {
  const init = 'handler.on("InitializeGraphics", async data => {';
  const ready = 'renderTaskState.gfx = gfx;';
  const exec = 'renderTaskState.operatorListIdx = gfx.executeOperatorList(operatorList, renderTaskState.operatorListIdx, resolve, reject, undefined, operationsFilter);';
  const executed = 'const currentOperatorListIdx = await this.#executeOperatorList(handler, renderTaskState);';
  const dispatch = 'renderTaskState.operatorListIdx = operatorListIdx;';
  const send = 'await this.#sendFrame(handler, renderTaskState, true);';
  source = replaceOnce(source,init,init+'\n      const readingStart = readingTime();');
  source = replaceOnce(source,ready,ready+`
        const probe = renderTaskState.probe = {type:'render', proxy:pageProxyId, id:renderTaskId,
          start:readingStart, ready:readingTime(), work:0, chunks:0, slices:0, draw:0, text:0, texts:0};
        const show = gfx[OPS.showText];
        gfx[OPS.showText] = function(...args) {
          const before = performance.now();
          const result = show.apply(this,args);
          probe.text += performance.now()-before;
          probe.texts++;
          return result;
        };`);
  source = replaceOnce(source,executed,executed+'\n      renderTaskState.probe.work += readingTime()-chunkStart;');
  source = replaceOnce(source,dispatch,`const chunkStart = readingTime();
      renderTaskState.probe.first ??= chunkStart;
      renderTaskState.probe.chunks++;
      `+dispatch);
  source = replaceOnce(source,exec,`const before = performance.now();
      `+exec+`
      renderTaskState.probe.draw += performance.now()-before;
      renderTaskState.probe.slices++;`);
  source = replaceOnce(source,send,`const probe = renderTaskState.probe;
            probe.frame = readingTime();
            probe.ops = currentOperatorListIdx;
            `+send+`
            probe.end = readingTime();
            readingChannel.postMessage(probe);`);
  return preamble+source;
}

module.exports = function workerProbes(chunkSize = 1000) {
  const read = name => readFileSync(require.resolve('pdfjs-dist/legacy/build/pdf.'+name+'.mjs'),'utf8');
  if (![500,1000,2000].includes(chunkSize)) throw Error('Unexpected PDF.js profile chunk size');
  const worker = replaceOnce(parser(read('worker')), 'static CHUNK_SIZE = 1000;', 'static CHUNK_SIZE = '+chunkSize+';');
  return { worker, renderer:renderer(read('renderer')), chunkSize };
};
