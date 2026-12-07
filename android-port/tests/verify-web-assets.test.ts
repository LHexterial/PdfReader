import { describe, expect, it } from 'vitest';
import { verifyWebAssets } from '../scripts/verify-web-assets.mjs';

function completeAssetList(extension: 'js' | 'mjs' = 'mjs') {
  return [
    'index-B-xvJkeV.js',
    'index-BybBAReD.css',
    `pdf.worker.min-CIqJB0yW.${extension}`,
    `pdf.renderer.min-BblVeTCm.${extension}`,
    'AmbienceSettingsPanel-C01jsTnM.js',
    'coreLexicon-D1j-576y.js',
    'pageFigures-4LpzXBUD.js',
  ];
}

describe('verifyWebAssets', () => {
  it.each(['js', 'mjs'] as const)('accepts complete Vite bundles with the .%s PDF extension', (extension) => {
    expect(() => verifyWebAssets(completeAssetList(extension))).not.toThrow();
  });

  it('rejects a missing worker even when other files start with pdf.worker', () => {
    const assets = completeAssetList().filter((name) => !name.startsWith('pdf.worker'));
    assets.push('pdf.worker.min-test.mjs.map', 'pdf.worker-helper.css');
    expect(() => verifyWebAssets(assets))
      .toThrow('Missing required Web bundle(s) in staging/assets/: pdf.worker.');
  });

  it('rejects a missing renderer', () => {
    const assets = completeAssetList().filter((name) => !name.startsWith('pdf.renderer'));
    expect(() => verifyWebAssets(assets))
      .toThrow('Missing required Web bundle(s) in staging/assets/: pdf.renderer.');
  });

  it('rejects missing Phase 12 / Stage 1 lazy chunks', () => {
    const assets = completeAssetList().filter(
      (name) => !name.startsWith('AmbienceSettingsPanel') && !name.startsWith('coreLexicon') && !name.startsWith('pageFigures'),
    );
    expect(() => verifyWebAssets(assets))
      .toThrow('Missing required Web bundle(s) in staging/assets/: AmbienceSettingsPanel, coreLexicon, pageFigures.');
  });

  it('reports all required bundles when none are present', () => {
    expect(() => verifyWebAssets([]))
      .toThrow('Missing required Web bundle(s) in staging/assets/: index.js, index.css, pdf.worker, pdf.renderer, AmbienceSettingsPanel, coreLexicon, pageFigures.');
  });
});
