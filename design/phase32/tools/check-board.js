/* Paste into the board's console (or run through the browser tools). Returns the failures; [] means it passed. */
(async () => {
  const { S, act } = window.board, bad = [], wait = n => new Promise(r => setTimeout(r, n)), $ = s => document.querySelector(s), check = (ok, name) => { if (!ok) bad.push(name); };
  const until = async (f, name, n = 200) => { while (n-- && !f()) await wait(50); check(f(), 'timed out: ' + name); };
  document.documentElement.dataset.motion = 'reduced';
  act.story(); await until(() => S.turns.length === 2 && !S.running, 'story');
  const plate = $('#blocks [data-type="function"]');
  check(plate.querySelectorAll('.plate-line[data-part]').length === 3, 'revision added one curve');
  check(S.blocks.length === 10, 'blocks: ' + S.blocks.length);
  check(!$('.plate-ghost'), 'reduced motion leaves no ghost');
  const line = plate.querySelector('[data-part="treated"]'), before = line.getAttribute('d'), other = $('#blocks [data-type="flow"]'), slider = plate.querySelector('[data-param="n"]');
  slider.value = 50; slider.dispatchEvent(new Event('input')); check(line.getAttribute('d') !== before && line.isConnected, 'slider redraws the same element'); check(other.isConnected, 'other plates untouched'); check(plate.querySelector('output').textContent === '50', 'value shown');
  plate.querySelector('[data-act="reset"]').click(); check($('#blocks [data-param="n"]').value === '12', 'reset');
  const word = $('[data-word="treated"]'); word.click(); check($('#blocks .plate[data-lit] [data-part="treated"][data-on]'), 'word lights its curve'); word.click(); check(!$('.plate[data-lit]'), 'word lets go');
  const body = document.getElementById('page').getBoundingClientRect().width; act.min(); check($('.sheet-slip') && !$('.sheet-dock'), 'put aside'); check(document.getElementById('page').getBoundingClientRect().width > body, 'page gets its room back'); $('.sheet-slip').click(); check($('.sheet-dock') && $('#blocks').children.length === 10, 'restored whole');
  act.close(); check(!$('.sheet-dock') && $('.toast'), 'closed with undo'); act.unclose(); check($('.sheet-dock'), 'undo');
  act.keep(); act['tab-book'](); check(document.querySelectorAll('.kept-page [data-b]').length === 10, 'kept in the notebook'); act['tab-sheet']();
  act.interrupt(); await until(() => S.stopped, 'interrupt'); check(!$('#blocks .plate-wait'), 'no half plate after a stop'); check($('.sheet-break'), 'break line');
  $('[data-act="continue"]').click(); await wait(100); await until(() => !S.running, 'continue'); check(document.querySelectorAll('#blocks .plate-title').length === 2 && !$('.sheet-break'), 'continued to the end');
  check(document.querySelectorAll('#blocks h2').length === 2, 'no repeated heading');
  for (const [auto, readOnly, opens] of [[true, false, true], [false, false, false], [true, true, false], [false, true, false]]) {
    Object.assign(S, { auto, readOnly }); act.story(); await until(() => S.turns.length === 2 && !S.running, 'story, auto ' + auto + ', read only ' + readOnly);
    check(!!$('.sheet-dock') === opens, `auto ${auto}, read only ${readOnly}: ${opens ? 'opens' : 'waits'}`);
    if (!opens) { check($('.sheet-card b'), 'the slip offers Open'); $('.sheet-card').click(); check($('#blocks')?.children.length === 10, 'opened by hand, complete'); }
  }
  Object.assign(S, { auto: true, readOnly: false });
  check(![...document.querySelectorAll('button')].some(b => !b.textContent.trim() && !b.ariaLabel), 'every button has a name');
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), app = $('#app');
  const rgb = name => { const p = document.createElement('i'); p.style.color = `var(${name})`; app.append(p); const v = getComputedStyle(p).color; p.remove(); c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = v => v.map(n => (n /= 255) <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((s, n, i) => s + n * [.2126, .7152, .0722][i], 0), ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const report = {}; for (const t of ['light', 'sepia', 'dark']) { app.dataset.theme = t; await wait(300); for (const [n, min] of [['--muted', 4.5], ['--ink', 7], ['--accent', 3], ['--quiet', 3]]) { const r = +ratio(n, '--sheet').toFixed(2); report[t + n] = r; check(r >= min, `${t} ${n} ${r}`); } }
  app.dataset.theme = 'light'; delete document.documentElement.dataset.motion;
  return { bad, report };
})()
