import { describe, expect, it } from 'vitest';
import { verifyWebAssets } from '../scripts/verify-web-assets.mjs';

describe('verifyWebAssets', () => {
  it.each(['js', 'mjs'])('accepts both hashed Vite bundles with the .%s extension', (extension) => {
    expect(() => verifyWebAssets([
      'index-test.js',
      `pdf.worker.min-CIqJB0yW.${extension}`,
      `pdf.renderer.min-BblVeTCm.${extension}`,
    ])).not.toThrow();
  });

  it('rejects a missing worker even when other files start with pdf.worker', () => {
    expect(() => verifyWebAssets([
      'pdf.renderer.min-test.mjs',
      'pdf.worker.min-test.mjs.map',
      'pdf.worker-helper.css',
    ])).toThrow('Missing PDF bundle(s) in staging/assets/: pdf.worker.');
  });

  it('rejects a missing renderer', () => {
    expect(() => verifyWebAssets(['pdf.worker.min-test.mjs']))
      .toThrow('Missing PDF bundle(s) in staging/assets/: pdf.renderer.');
  });

  it('reports both bundles when neither is present', () => {
    expect(() => verifyWebAssets([]))
      .toThrow('Missing PDF bundle(s) in staging/assets/: pdf.worker, pdf.renderer.');
  });
});
