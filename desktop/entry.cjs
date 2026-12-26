'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const env = process.env;
const data = env.XDG_DATA_HOME || path.join(env.HOME, '.local/share');
const config = env.XDG_CONFIG_HOME || path.join(env.HOME, '.config');
const apps = path.join(data, 'applications');
const icons = path.join(data, 'icons/hicolor');
const launcher = path.join(env.XDG_BIN_HOME || path.join(env.HOME, '.local/bin'), 'lexipdf');
const source = path.join(__dirname, 'lexipdf');
const entry = path.join(apps, 'lexipdf.desktop');
const manifest = path.join(data, 'lexipdf-entry-v1.json');
const template = fs.readFileSync(path.join(__dirname, 'lexipdf.desktop.in'), 'utf8');
const targets = new Map([
  [launcher, null],
  [entry, null],
  [path.join(icons, '192x192/apps/lexipdf.png'), 'icons/icon-192.png'],
  [path.join(icons, '512x512/apps/lexipdf.png'), 'icons/icon-512.png'],
  [path.join(icons, 'scalable/apps/lexipdf.svg'), 'favicon.svg'],
]);

function fingerprint(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (stat.isSymbolicLink()) return 'link:' + fs.readlinkSync(file);
  if (!stat.isFile()) throw new Error('Unexpected file type: ' + file);
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function refresh() {
  spawnSync('update-desktop-database', [apps]);
  spawnSync('gtk-update-icon-cache', ['-f', '-t', icons]);
}

function pdfDefault() {
  const result = spawnSync('xdg-mime', ['query', 'default', 'application/pdf'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Cannot check the default PDF reader with xdg-mime.');
  return result.stdout.trim();
}

function main() {
  const install = process.argv[2] === 'install';
  const recorded = fingerprint(manifest) !== null;
  const previous = recorded ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  if (recorded && (previous.version !== 1 || !previous.files)) throw new Error('Invalid record: ' + manifest);
  // Recognize a pre-manifest installation only by the matching repo link and exact legacy entry.
  const legacy = !recorded && fingerprint(launcher) === 'link:' + source &&
    fs.lstatSync(entry, { throwIfNoEntry: false })?.isFile() &&
    fs.readFileSync(entry, 'utf8') === template.replaceAll('$LAUNCHER_DST', () => launcher);
  const owned = new Set();
  const conflicts = [];
  for (const [file, icon] of targets) {
    const current = fingerprint(file);
    if (current === null) continue;
    if (current === previous.files?.[file] ||
        (legacy && (!icon || current === fingerprint(path.join(__dirname, '../public', icon))))) {
      owned.add(file);
    } else conflicts.push(file);
  }
  for (const file of conflicts) console.error('Preserving unrecognized or modified file:', file);
  if (!install) {
    for (const file of owned) fs.unlinkSync(file);
    if (recorded) fs.unlinkSync(manifest);
    if (owned.size) refresh();
    console.log('User data preserved at', path.join(data, 'lexipdf'));
    return;
  }
  if (conflicts.length) throw new Error('Resolve the conflicts above before installing.');
  if (/[\r\n]/.test(launcher)) throw new Error('Unsupported newline in launcher path.');
  fs.mkdirSync(config, { recursive: true });
  fs.accessSync(config, fs.constants.W_OK);
  const before = pdfDefault();
  const raw = launcher.replaceAll('\\', '\\\\');
  const quoted = launcher.replace(/["`$\\]/g, c => '\\' + c).replaceAll('\\', '\\\\').replaceAll('%', '%%');
  const content = template.replace('Exec=$LAUNCHER_DST', () => 'Exec="' + quoted + '"')
    .replace('TryExec=$LAUNCHER_DST', () => 'TryExec=' + raw);
  const backups = new Map();
  const files = {};
  try {
    for (const [file, icon] of targets) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (owned.has(file)) {
        const backup = file + '.backup-' + process.pid;
        if (fingerprint(backup) !== null) throw new Error('Backup exists: ' + backup);
        fs.renameSync(file, backup);
        backups.set(file, backup);
      }
      if (file === launcher) fs.symlinkSync(source, file);
      else if (file === entry) fs.writeFileSync(file, content, { flag: 'wx' });
      else fs.copyFileSync(path.join(__dirname, '../public', icon), file, fs.constants.COPYFILE_EXCL);
      files[file] = fingerprint(file);
    }
    refresh();
    if (before && pdfDefault() !== before) {
      const restore = spawnSync('xdg-mime', ['default', before, 'application/pdf']);
      const actual = pdfDefault();
      if (restore.status !== 0 || actual !== before) {
        throw new Error('Failed to restore ' + before + ', detected ' + actual);
      }
    }
    const tmp = manifest + '.' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, files }), { flag: 'wx' });
    fs.renameSync(tmp, manifest);
  } catch (error) {
    for (const file of Object.keys(files)) fs.unlinkSync(file);
    for (const [file, backup] of backups) fs.renameSync(backup, file);
    refresh();
    throw error;
  }
  for (const backup of backups.values()) fs.unlinkSync(backup);
  console.log('Installed LexiPDF:', entry);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
