import { afterEach, beforeEach, expect, it, describe } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe.skipIf(process.platform !== 'linux')('Linux desktop installer', () => {
  let home: string, bin: string, data: string, launcher: string, entry: string;
  function run(action = 'install', mode = 'implicit', status = 0) {
    const result = spawnSync('bash', [join(home, 'desktop', action + '.sh')], {
      encoding: 'utf8',
      env: { PATH: home + '/mock:' + process.env.PATH, HOME: home, XDG_CONFIG_HOME: home + '/config',
        XDG_DATA_HOME: data, XDG_BIN_HOME: bin, MODE: mode, ENTRY: entry },
    });
    expect(result.status, result.stderr).toBe(status);
    return result.stderr;
  }
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'lexipdf-'));
    bin = home + '/my bin';
    data = home + '/share';
    launcher = bin + '/lexipdf';
    entry = data + '/applications/lexipdf.desktop';
    for (const dir of [bin, data + '/applications', data + '/lexipdf', home + '/mock', home + '/dist'])
      mkdirSync(dir, { recursive: true });
    cpSync('desktop', home + '/desktop', { recursive: true, filter: path => !path.includes('node_modules') });
    for (const file of ['icons/icon-192.png', 'icons/icon-512.png', 'favicon.svg'])
      cpSync('public/' + file, home + '/public/' + file);
    writeFileSync(home + '/dist/index.html', '');
    writeFileSync(data + '/lexipdf/library', 'book');
    for (const cmd of ['update-desktop-database', 'gtk-update-icon-cache'])
      writeFileSync(home + '/mock/' + cmd, '#!/bin/sh\nexit 0', { mode: 0o755 });
    writeFileSync(home + '/mock/xdg-mime', `#!/bin/sh
test -d "$XDG_CONFIG_HOME" || exit 2
if test "$1" = default; then
  test "$MODE" != fail || exit 1
  test "$MODE" = noop || echo "$2" > "$HOME/restored"
elif test "$MODE" = lexi; then echo lexipdf.desktop
elif test -f "$HOME/restored"; then cat "$HOME/restored"
elif test "$MODE" != explicit && test -f "$ENTRY"; then echo lexipdf.desktop
else echo reader.desktop
fi`, { mode: 0o755 });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  it('reports all collisions before writing', () => {
    for (const file of [launcher, entry]) writeFileSync(file, 'mine');
    const errors = run('install', 'implicit', 1);
    for (const file of [launcher, entry]) {
      expect(errors).toContain(file);
      expect(readFileSync(file, 'utf8')).toBe('mine');
    }
    expect(existsSync(data + '/icons')).toBe(false);
  });
  it.each(['implicit', 'explicit', 'lexi'])('preserves %s defaults and replacements', mode => {
    run('install', mode);
    run('install', mode);
    expect(existsSync(home + '/restored')).toBe(mode === 'implicit');
    expect(readlinkSync(launcher)).toBe(home + '/desktop/lexipdf');
    expect(readFileSync(entry, 'utf8')).toContain('Exec="' + launcher + '" %F');
    rmSync(launcher);
    writeFileSync(launcher, 'mine');
    expect(run('uninstall')).toContain(launcher);
    run('uninstall');
    expect(readFileSync(launcher, 'utf8')).toBe('mine');
    expect(existsSync(entry)).toBe(false);
    expect(readFileSync(data + '/lexipdf/library', 'utf8')).toBe('book');
  });
  it('keeps an edited desktop entry on reinstall and uninstall', () => {
    run();
    writeFileSync(entry, 'custom');
    expect(run('install', 'implicit', 1)).toContain(entry);
    expect(run('uninstall')).toContain(entry);
    expect(readFileSync(entry, 'utf8')).toBe('custom');
  });
  it.each(['fail', 'noop'])('rolls back when restoration is %s', mode => {
    expect(run('install', mode, 1)).toContain('reader.desktop');
    expect(existsSync(entry)).toBe(false);
    expect(existsSync(launcher)).toBe(false);
  });
});
