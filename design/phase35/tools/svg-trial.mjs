// Live only after authorization. Pass a new private output path. Supply the key through stdin or MODEL_TEST_KEY.
import { appendFileSync, writeFileSync } from 'node:fs';
import { figureRules } from '../../../src/core/plates/instructions.ts';

const questions = [
  'Show a triangle with its altitude to the base and a right-angle mark.',
  'Show a circle, its radius and a tangent meeting at a right angle.',
  'Show the two diagonals of a non-square rectangle and mark their midpoint.',
  'Draw a converging lens and two parallel incident rays meeting at its focus.',
  'Show a ray reflecting from a plane mirror, the normal and equal angles.',
  'Show a pendulum displaced from vertical, with its angle and length.',
  'Draw a horizontal spring attached to a wall and a sliding block.',
  'Show a simply supported beam with one downward load at the centre.',
  'Show two concentric circular wavefronts and an outward direction arrow.',
  'Show a Cartesian vector and its dashed horizontal and vertical projections.',
  '画一张杠杆示意图，标出支点、动力和阻力。',
  '画一个装有液体的烧杯，标出液面和浸入液体的温度计。',
  '画两个部分相交的集合，标出 A、B 和交集。',
  '画一张月食示意图，标出太阳、地球和月球，注明不按比例。',
  '画一段横截面逐渐变窄的水平管道，标出入口和出口。',
];
const [mode, out] = process.argv.slice(2);
if (mode !== '--live' || !out || questions.length !== 15) throw Error('Expected --live NEW_OUTPUT_FILE');
let key = process.env.MODEL_TEST_KEY;
if (!key && !process.stdin.isTTY) {
  key = '';
  for await (const part of process.stdin) key += part;
}
key = key?.trim();
if (!key || !/^sk-[\w-]+$/.test(key)) throw Error('Missing or invalid key');
writeFileSync(out, '', { flag: 'wx', mode: 0o600 });
let next = 0, stop = false;
async function worker() {
  while (!stop && next < questions.length) {
    const id = ++next;
    const messages = [{ role: 'system', content: figureRules },
      { role: 'user', content: 'Return one illustrative SVG plate in a plate fence. ' + questions[id - 1] }];
    try {
      const r = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: 'deepseek-flash', thinking: { type: 'disabled' }, messages, stream: false }),
      });
      if (!r.ok) throw Error('HTTP ' + r.status);
      const data = await r.json();
      const { message, finish_reason } = data.choices[0];
      appendFileSync(out, JSON.stringify({ id, answer: message.content, finish_reason, usage: data.usage }) + '\n');
      console.log('Completed', id);
    } catch (error) {
      stop = true;
      appendFileSync(out, JSON.stringify({ id, failed: true }) + '\n');
      console.error('Stopped at', id, /^HTTP \d+$/.test(error.message) ? error.message : error.name);
      process.exitCode = 1;
    }
  }
}
await Promise.all([worker(), worker()]);
