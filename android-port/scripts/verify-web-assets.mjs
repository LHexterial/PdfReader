const requiredBundles = [
  { name: 'index.js', pattern: /^index(?:-[\w-]+)?\.m?js$/ },
  { name: 'index.css', pattern: /^index(?:-[\w-]+)?\.css$/ },
  { name: 'pdf.worker', pattern: /^pdf\.worker(?:\.min)?(?:-[\w-]+)?\.m?js$/ },
  { name: 'pdf.renderer', pattern: /^pdf\.renderer(?:\.min)?(?:-[\w-]+)?\.m?js$/ },
  { name: 'AmbienceSettingsPanel', pattern: /^AmbienceSettingsPanel(?:-[\w-]+)?\.m?js$/ },
  { name: 'coreLexicon', pattern: /^coreLexicon(?:-[\w-]+)?\.m?js$/ },
  { name: 'pageFigures', pattern: /^pageFigures(?:-[\w-]+)?\.m?js$/ },
];

/** @param {readonly string[]} filenames */
export function verifyWebAssets(filenames) {
  const missing = requiredBundles
    .filter(({ pattern }) => !filenames.some((filename) => pattern.test(filename)))
    .map(({ name }) => name);
  if (missing.length > 0) {
    throw new Error(`Missing required Web bundle(s) in staging/assets/: ${missing.join(', ')}. Rebuild the Web project before syncing Android.`);
  }
}
