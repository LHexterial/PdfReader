import { cp, copyFile, lstat, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { injectAndroidBridge } from './html-injector.mjs';
import { verifyWebAssets } from './verify-web-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, '../dist');
const target = join(root, 'web-dist');

try {
  const sourceIndex = join(source, 'index.html');
  if (!(await lstat(sourceIndex).catch(() => null))?.isFile()) {
    throw new Error('Missing ../dist/index.html. Build the Web project separately before syncing Android.');
  }
  const sourceHtml = await readFile(sourceIndex, 'utf8');

  const staging = await mkdtemp(join(root, '.sync-web-'));
  try {
    await cp(source, staging, {
      recursive: true,
      async filter(path) {
        if ((await lstat(path)).isSymbolicLink()) {
          throw new Error(`Unexpected symbolic link in the Web build: ${path}`);
        }
        return true;
      },
    });
    const index = join(staging, 'index.html');
    if (await readFile(index, 'utf8') !== sourceHtml || await readFile(sourceIndex, 'utf8') !== sourceHtml) {
      throw new Error('The Web build changed during sync. Retry after the Web build finishes.');
    }
    const assets = await readdir(join(staging, 'assets'), { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    verifyWebAssets(assets.filter((asset) => asset.isFile()).map((asset) => asset.name));

    const html = injectAndroidBridge(sourceHtml);
    await build({
      entryPoints: [join(root, 'src/bridge/index.ts')],
      outfile: join(staging, 'android-bridge.js'),
      bundle: true,
      format: 'iife',
      target: 'chrome110',
    });
    await copyFile(join(root, 'src/styles/android-shell.css'), join(staging, 'android-shell.css'));
    await writeFile(index, html);

    await rm(target, { recursive: true, force: true });
    await rename(staging, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  console.log('Synced ../dist → web-dist and injected the Android bridge.');
} catch (error) {
  console.error(`Web sync failed: ${error.message}`);
  process.exitCode = 1;
}
