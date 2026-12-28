// Offline integration check. Never reuse the owner's runs or provider settings.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { questions } from './model-questions.mjs';

test('the offline runner completes all 60 questions and replay leaves the log untouched', () => {
  const out = mkdtempSync(join(tmpdir(), 'lexipdf-model-check-'));
  const run = (...args) => execFileSync(process.execPath, ['design/phase32/tools/model-test.mjs', ...args], {
    encoding: 'utf8', timeout: 90_000, env: { ...process.env, MODEL_TEST_KEY: '' },
  });
  try {
    assert.match(run('--mock', '--out', out), /SELF-CHECK PASSED/);
    const file = join(out, 'mock', 'answers.jsonl');
    const log = readFileSync(file, 'utf8');
    const rows = log.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(rows.length, 60);
    assert.deepEqual(rows.map(row => row.id).sort(), questions.map(q => q.id).sort());
    assert.ok(rows.every(row => !row.error && row.requests === row.sizes.length));
    const summary = JSON.parse(readFileSync(join(out, 'mock', 'summary.json'), 'utf8'));
    assert.equal(summary.requests, rows.reduce((n, row) => n + row.requests, 0));
    assert.match(run('--replay', file), /Offline replay/);
    assert.equal(readFileSync(file, 'utf8'), log);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
