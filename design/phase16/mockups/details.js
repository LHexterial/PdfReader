/* Phase 16 review board · "Details" gallery. Each card is one refinement from design/phase16/details.md, with a live demo where
   behaviour matters more than looks. Exposes window.P16Details = { section, wire }. */
(() => {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const CARDS = [
    { id: 'focus', t: ['双层焦点环', 'Two-layer focus ring'], why: ['先留一圈与底色同色的间隙，再画 2px 陶土色环；用 box-shadow 画，跟随圆角。按 Tab 试试。', 'A gap in the surface color, then a 2px clay ring, drawn with box-shadow so it follows the radius. Try Tab.'], tok: '--focus-ring-gap · --focus-gap', pr: 'A',
      demo: ({ L }) => `<button class="d-btn">${L('打开 PDF', 'Open PDF')}</button><button class="d-btn primary">${L('继续阅读', 'Keep reading')}</button><input class="d-input" placeholder="${L('输入框聚焦是柔光，不是环', 'Inputs glow instead')}">` },
    { id: 'composer', t: ['输入区聚焦', 'Composer focus'], why: ['聚焦时边线转向陶土色并带 4px 极淡光晕；插入符为陶土色，在长段文字中也容易找到。', 'On focus the border warms toward clay with a faint 4px glow; the caret is clay so it is easy to find in long text.'], tok: '--composer-glow · --caret', pr: 'E',
      demo: ({ L }) => `<div class="d-composer"><textarea rows="2" placeholder="${L('点这里输入…', 'Click and type…')}"></textarea><div class="row"><span class="send">${window.ICON('arrow-up')}</span></div></div>` },
    { id: 'tip', t: ['提示的“预热”', 'Tooltip warm-up'], why: ['第一个提示等 500ms，避免路过就弹；之后 800ms 内移到相邻按钮只等 120ms。提示里带快捷键，有文字标签的按钮不加提示。', 'The first tooltip waits 500ms so passing over does nothing; within 800ms of the last one, neighbours show after 120ms. Tooltips carry the shortcut; labelled buttons get none.'], tok: '--tooltip-delay · --tooltip-warm-delay', pr: 'D',
      demo: () => `<div class="d-row" id="d-tip">${[['mouse-pointer-2', '选择', 'Select', 'V'], ['highlighter', '高亮', 'Highlight', 'H'], ['underline', '下划线', 'Underline', 'U'], ['square-dashed', '区域', 'Area', 'A'], ['sticky-note', '便签', 'Note', 'N']].map(([ic, zh, en, k]) => `<span class="icon-btn" tabindex="0" data-zh="${zh}" data-en="${en}" data-k="${k}">${window.ICON(ic)}</span>`).join('')}</div>` },
    { id: 'hairline', t: ['半像素细线', 'Half-pixel hairlines'], why: ['在 2× 屏上分隔线降为 0.5px，列表不再像表格；高对比度模式下恢复 1px。', 'On 2× screens dividers drop to 0.5px so lists stop looking like tables; high-contrast mode restores 1px.'], tok: '--hairline', pr: 'A',
      demo: ({ L }) => `<div class="d-col"><div class="hl-list one"><div>Abstract</div><div>1 Introduction</div><div>2 Related work</div></div><span class="d-label">1px</span></div><div class="d-col"><div class="hl-list half"><div>Abstract</div><div>1 Introduction</div><div>2 Related work</div></div><span class="d-label">--hairline${devicePixelRatio >= 2 ? ' = 0.5px' : L('（本屏 1px）', ' (1px on this screen)')}</span></div>` },
    { id: 'grain', t: ['书桌纹理', 'Desk grain'], why: ['只在书桌底色上叠一层几乎看不见的纸纤维（静态平铺，无重绘成本）；面板、弹层和 PDF 保持干净。高对比度与系统高对比主题下关闭。', 'A barely visible paper fibre on the desk only (a static tile, no repaint cost); panels, popovers and the PDF stay clean. Off in high-contrast modes.'], tok: '--desk-grain', pr: 'A',
      demo: ({ L }) => `<div class="grain-split"><div>${L('纯色', 'Flat')}</div><div class="g">${L('纹理', 'Grain')}</div></div>` },
    { id: 'radii', t: ['同心圆角', 'Concentric radii'], why: ['内圆角 = 外圆角 − 内边距。16px 面板内缩 8px 的行用 8px 圆角，弧线才平行。', 'Inner radius = outer radius − padding. A 16px panel with 8px padding holds 8px rows, so the curves run parallel.'], tok: '--radius-lg − --space-2 = --radius-sm', pr: 'D · E',
      demo: ({ L }) => `<div class="d-col"><div class="conc" style="border-radius:16px"><div style="border-radius:8px"></div></div><span class="d-label ok">16 − 8 = 8 ✓</span></div><div class="d-col"><div class="conc" style="border-radius:16px"><div style="border-radius:16px"></div></div><span class="d-label no">16 / 16</span></div>` },
    { id: 'wrap', t: ['平衡换行（含中文词组）', 'Balanced breaks, CJK-aware'], why: ['标题用 text-wrap: balance，避免末行只剩一个词。但中文单用 balance 会把词拆开（“读几 / 页”），所以中文标题再加 word-break: keep-all 与 <wbr> 词组提示，只在词组之间断行。', 'Titles use text-wrap: balance so no last line is a single word. On its own, balance splits Chinese words, so Chinese titles add word-break: keep-all and <wbr> phrase hints and break only between phrases.'], tok: 'balance · keep-all · <wbr>', pr: 'B',
      demo: ({ L }) => {
        const zh = document.documentElement.lang !== 'en';
        const plain = L('晚上好，读几页安静的书。', 'Good evening. A few quiet pages?');
        const phrased = L('晚上好，<wbr>读几页<wbr>安静的书。', 'Good evening. A few quiet pages?');
        return `<div class="d-col"><div class="wrap-box plain">${plain}</div><span class="d-label no">wrap</span></div>`
          + (zh ? `<div class="d-col"><div class="wrap-box bal">${plain}</div><span class="d-label no">balance</span></div>` : '')
          + `<div class="d-col"><div class="wrap-box bal phrase">${phrased}</div><span class="d-label ok">${zh ? 'balance + keep-all' : 'balance'}</span></div>`;
      } },
    { id: 'hang', t: ['悬挂引号与旧式数字', 'Hanging quotes, old-style figures'], why: ['以引号开头的段落把引号挂到行外，文字左边缘对齐；衬线正文用旧式数字融入文字，界面数字仍用等宽齐线数字。', 'Paragraphs opening with a quote hang it outside the measure so the text edge stays straight. Serif prose uses old-style figures; interface numbers stay tabular lining.'], tok: 'hanging-punctuation · font-variant-numeric', pr: 'E',
      demo: () => `<div class="prose"><p class="hang">“Those traces are the most salient record we have.”</p><p class="osf">Across 48 sessions in 2019–2024, lookups rose 37%.</p><p><span class="tnum">Page 12 / 148 · 125%</span></p></div>` },
    { id: 'mid', t: ['中间省略', 'Middle truncation'], why: ['长文件名保留开头和结尾（版本号、扩展名往往在结尾），从中间省略；悬停显示全名。拖动滑块改变宽度。', 'Long file names keep their start and end (versions and extensions live at the end) and lose the middle; hover shows the full name. Drag to resize.'], tok: 'middleEllipsis()', pr: 'C · D',
      demo: () => `<div class="demo-inner" style="width:100%;display:flex;flex-direction:column;gap:8px" id="d-mid"><div class="mid-name" data-full="attention-is-all-you-need-annotated-reading-notes-v3-final.pdf"></div><div class="mid-name end">attention-is-all-you-need-annotated-reading-notes-v3-final.pdf</div><input class="d-range" type="range" min="140" max="300" value="230" aria-label="Width"></div>` },
    { id: 'roll', t: ['页码滚动', 'Rolling page number'], why: ['翻页时只有变化的那一位数字上下滚动，宽度不跳；减少动效时直接替换。', 'When the page changes only the digits that changed roll, and the width never jumps; with reduced motion they swap instantly.'], tok: '--dur-2 · tabular-nums', pr: 'D',
      demo: ({ L }) => `<div class="d-row" id="d-roll"><button class="d-btn" data-d="-1" aria-label="${L('上一页', 'Previous page')}">${window.ICON('chevron-left')}</button><span class="page-pill"><span class="roll" aria-live="polite"></span><span>/ 148</span></span><button class="d-btn" data-d="1" aria-label="${L('下一页', 'Next page')}">${window.ICON('chevron-right')}</button></div>` },
    { id: 'enter', t: ['入场顺序', 'Sequenced entrance'], why: ['冷启动时问候语、输入区、列表依次淡入上移 6px，间隔 60ms，总时长 < 400ms；只播一次。', 'On cold start the greeting, input and list fade up 6px in turn, 60ms apart, under 400ms total, once.'], tok: '--stagger', pr: 'C',
      demo: ({ L }) => `<div class="enter-stage go" id="d-enter"><div class="g1" style="--n:0">${L('早上好，今天读点什么？', 'Good morning. What shall we read?')}</div><div class="g2" style="--n:1"></div><div class="g3" style="--n:2"></div><div class="g3" style="--n:3;width:70%"></div></div><button class="d-btn" data-replay>${L('重播', 'Replay')}</button>` },
    { id: 'send', t: ['发送 → 停止', 'Send becomes stop'], why: ['生成中发送键变为墨色方块“停止”，同一位置、同一尺寸，不需要找另一个按钮。点击切换。', 'While generating, send turns into an ink-colored stop square in the same place and size. Click to toggle.'], tok: '.send.stop', pr: 'E',
      demo: ({ L }) => `<div class="d-row" id="d-send"><span class="breath" hidden><i></i><i></i><i></i></span><button class="send" style="border:0;cursor:default" aria-label="${L('发送', 'Send')}">${window.ICON('arrow-up')}</button></div>` },
    { id: 'fade', t: ['滚动边缘渐隐', 'Scroll-edge fades'], why: ['面板顶部不画分隔线，只有内容向上滚出时才淡出 20px；到底时底部渐隐消失。滚动试试。', 'No divider under panel headers; a 20px fade appears only when content has scrolled past that edge, and the bottom fade goes away at the end. Scroll it.'], tok: '--edge-fade · .fade-edges', pr: 'D · E',
      demo: () => `<div class="fade-list fade-edges" id="d-fade">${['Abstract', '1 Introduction', '1.1 Motivation', '2 Related work', '2.1 Active reading', '2.2 Spatial memory', '3 Logging setup', '4 Findings', '4.1 Annotation density', '4.2 Lookups', '5 Margin maps', 'References'].map((x) => `<div>${x}</div>`).join('')}</div>` },
    { id: 'hit', t: ['触控热区', 'Touch targets'], why: ['图标按钮视觉 32px，但在粗指针设备上点击区域扩到 44px（虚线）；不改变布局。', 'Icon buttons look 32px but get a 44px target on coarse pointers (dashed), without changing layout.'], tok: '--hit-min', pr: 'F',
      demo: () => `<div class="d-row" style="gap:20px">${['list', 'highlighter', 'lexi-reading-lamp', 'languages'].map((ic) => `<span class="icon-btn hit">${window.ICON(ic)}</span>`).join('')}</div>` },
    { id: 'load', t: ['加载节奏', 'Loading rhythm'], why: ['300ms 内完成的请求不显示任何加载状态；一旦显示骨架，至少停留 450ms，避免一闪而过。试试两种速度。', 'Requests that finish within 300ms show no loading state at all; once a skeleton appears it stays at least 450ms so it never flickers. Try both.'], tok: '--loading-delay · --loading-min', pr: 'E',
      demo: ({ L }) => `<div style="width:100%" id="d-load"><div class="d-row" style="margin-bottom:8px"><button class="d-btn" data-ms="150">${L('快（150ms）', 'Fast (150ms)')}</button><button class="d-btn" data-ms="900">${L('慢（900ms）', 'Slow (900ms)')}</button></div><div class="load-box answer"></div><div class="load-log"></div></div>` },
    { id: 'toast', t: ['可撤销，而不是确认', 'Undo instead of confirm'], why: ['删除高亮、移除最近文档不弹确认框，而是给 5 秒撤销；倒计时细线在悬停或聚焦时暂停。', 'Deleting a highlight or removing a recent document skips the confirm dialog and offers 5 seconds of undo; the hairline timer pauses on hover or focus.'], tok: '.toast .timer', pr: 'F',
      demo: ({ L }) => `<div style="width:100%" id="d-toast"><button class="d-btn" data-go>${L('删除一条高亮', 'Delete a highlight')}</button></div>` },
    { id: 'empty', t: ['空状态说人话', 'Empty states that guide'], why: ['用标志同一图形语言的小插图，一句话说明这里会出现什么，一句话说明怎么开始（带快捷键）。', 'A small drawing in the logo’s own language, one line on what will appear here, and one on how to start, with the shortcut.'], tok: 'glyph.svg', pr: 'E',
      demo: ({ L }) => `<div class="empty">${window.LOGO_GLYPH.replace('<svg', '<svg class="glyph"')}<b>${L('还没有笔记', 'No notes yet')}</b><span>${L('选中文字后按 <span class="kbd">N</span> 写下第一条。', 'Select text and press <span class="kbd">N</span> to write the first one.')}</span></div>` },
    { id: 'new', t: ['“界面已更新”', '“What’s new” card'], why: ['更新后首次启动显示一次，说清楚按钮搬去了哪里；可关闭，不遮挡阅读区。', 'Shown once after the update, saying where buttons moved; dismissible, never over the page.'], tok: 'whatsNew.*', pr: 'I',
      demo: ({ L }) => `<div class="whatsnew"><div class="t"><span class="dot"></span>${L('界面已更新', 'A quieter new look')}</div><p>${L('更多操作移到了「⋯」菜单和命令面板（<span class="kbd">Ctrl K</span>）。', 'More actions now live in the “⋯” menu and the command palette (<span class="kbd">Ctrl K</span>).')}</p><div class="d-row"><button class="d-btn primary">${L('知道了', 'Got it')}</button><button class="d-btn">${L('看看变化', 'Show me')}</button></div></div>` },
    { id: 'more', t: ['更高对比度', 'More contrast'], why: ['系统开启“增强对比度”时，细线与次要文字自动加深、纹理关闭。右侧直接读取 tokens.next.css 中的媒体查询规则模拟。', 'When the system asks for more contrast, lines and secondary text darken and the grain turns off. The right side applies the real rules from tokens.next.css.'], tok: '@media (prefers-contrast: more)', pr: 'A',
      demo: ({ L }) => `<div class="d-row" style="width:100%" id="d-sim">${[L('默认', 'Default'), L('更高对比度', 'More contrast')].map((n, i) => `<div class="sim" ${i ? 'data-more' : ''}><div class="l1">${n}</div><div class="l2">${L('次要文字', 'Secondary text')}</div><div class="l3">${L('说明与占位', 'Captions')}</div><div class="in"></div></div>`).join('')}</div>` },
  ];

  let galleryTheme = null;
  function section({ L, theme }) {
    galleryTheme = galleryTheme ?? (theme === 'dark' ? 'dark' : theme);
    return `<section class="section" id="details"><header><h2>${L('细节', 'Details')}</h2><span class="tag">details.md</span></header>
      <p class="note">${L('让界面显得“讲究”的，往往是这些不显眼的地方。每张卡对应 <b>details.md</b> 中的一条，带可交互的演示；下方各画面也已采用。', 'Polish mostly lives in places nobody points at. Each card is one entry in <b>details.md</b> with a working demo; the screens below already use them.')}</p>
      <div class="app-shell details-shell" data-design="next" data-theme="${galleryTheme}">
        <div class="details-head"><span class="quiet sm">${L('卡片可交互：Tab、悬停、点击、滚动。', 'Cards are live: Tab, hover, click, scroll.')}</span>
          <span class="seg" role="group" aria-label="Gallery theme">${['light', 'sepia', 'dark'].map((t) => `<button data-gtheme="${t}" aria-pressed="${t === galleryTheme}">${{ light: L('浅色', 'Light'), sepia: L('护眼纸', 'Sepia'), dark: L('深色', 'Dark') }[t]}</button>`).join('')}</span></div>
        <div class="d-grid">${CARDS.map((c) => `<article class="d-card" id="card-${c.id}"><h4>${L(...c.t)}</h4><p class="why">${L(...c.why)}</p><div class="demo">${c.demo({ L })}</div><div class="meta"><code>${c.tok}</code><span class="pr">PR ${c.pr}</span></div></article>`).join('')}</div>
      </div></section>`;
  }

  /* ── behaviours ── */
  function middleEllipsis(text, maxW, measure) {
    if (measure(text) <= maxW) return text;
    const dot = text.lastIndexOf('.');
    const ext = dot > 0 && text.length - dot <= 6 ? text.slice(dot) : '';
    const base = ext ? text.slice(0, dot) : text;
    const build = (k) => { const head = Math.ceil(k * 0.6); return `${base.slice(0, head).trimEnd()}…${base.slice(base.length - (k - head)).trimStart()}${ext}`; };
    let lo = 0, hi = base.length;
    while (lo < hi) { const k = Math.ceil((lo + hi) / 2); if (measure(build(k)) <= maxW) lo = k; else hi = k - 1; }
    return build(lo);
  }

  function wire({ L }) {
    const root = document.getElementById('details');
    if (!root) return;
    const shell = root.querySelector('.details-shell');
    const css = (n) => getComputedStyle(shell).getPropertyValue(n).trim();
    const ms = (n) => parseFloat(css(n)) || 0;

    root.querySelectorAll('[data-gtheme]').forEach((b) => (b.onclick = () => {
      galleryTheme = b.dataset.gtheme;
      shell.dataset.theme = galleryTheme;
      root.querySelectorAll('[data-gtheme]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      simulateMore();
    }));

    // Tooltip warm-up.
    const tipRow = root.querySelector('#d-tip');
    let tip, timer, lastHide = 0;
    const hide = () => { clearTimeout(timer); if (tip) { tip.remove(); tip = null; lastHide = performance.now(); } };
    tipRow.querySelectorAll('.icon-btn').forEach((btn) => {
      const show = () => {
        clearTimeout(timer);
        const warm = performance.now() - lastHide < ms('--tooltip-cooldown');
        timer = setTimeout(() => {
          hide();
          tip = document.createElement('div');
          tip.className = 'tip';
          tip.setAttribute('role', 'tooltip');
          tip.innerHTML = `${btn.dataset[document.documentElement.lang === 'en' ? 'en' : 'zh']}<span class="k">${btn.dataset.k}</span>`;
          const demo = btn.closest('.demo');
          demo.append(tip);
          const b = btn.getBoundingClientRect(), d = demo.getBoundingClientRect();
          tip.style.left = `${b.left - d.left + b.width / 2 - tip.offsetWidth / 2}px`;
          tip.style.top = `${b.top - d.top - tip.offsetHeight - 6}px`;
        }, warm ? ms('--tooltip-warm-delay') : ms('--tooltip-delay'));
      };
      btn.addEventListener('pointerenter', show);
      btn.addEventListener('focus', show);
      btn.addEventListener('pointerleave', hide);
      btn.addEventListener('blur', hide);
    });

    // Middle ellipsis.
    const mid = root.querySelector('#d-mid');
    const ctx = document.createElement('canvas').getContext('2d');
    const fitMid = () => {
      const w = +mid.querySelector('input').value;
      mid.querySelectorAll('.mid-name').forEach((el) => el.style.setProperty('--w', `${w}px`));
      const el = mid.querySelector('[data-full]');
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      el.textContent = middleEllipsis(el.dataset.full, w - 20, (t) => ctx.measureText(t).width);
      el.title = el.dataset.full;
    };
    mid.querySelector('input').oninput = fitMid;
    document.fonts?.ready.then(fitMid);
    fitMid();

    // Rolling digits.
    const roll = root.querySelector('#d-roll');
    let page = 9;
    const drawRoll = () => {
      const r = roll.querySelector('.roll');
      const digits = String(page).padStart(3, ' ').split('');
      if (r.children.length !== 3) r.innerHTML = digits.map(() => `<span class="col"><span>${[...'0123456789'].map((d) => `<i>${d}</i>`).join('')}<i>&nbsp;</i></span></span>`).join('');
      [...r.children].forEach((col, i) => {
        const d = digits[i] === ' ' ? 10 : +digits[i];
        col.style.width = digits[i] === ' ' ? '0' : '0.62em';
        col.firstElementChild.style.transform = `translateY(${-d * 20}px)`;
      });
      r.setAttribute('aria-label', String(page));
    };
    roll.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { page = Math.min(148, Math.max(1, page + +b.dataset.d)); drawRoll(); }));
    drawRoll();

    // Entrance replay.
    root.querySelector('[data-replay]').onclick = () => {
      const st = root.querySelector('#d-enter');
      st.classList.remove('go');
      void st.offsetWidth;
      st.classList.add('go');
    };

    // Send ↔ stop.
    const send = root.querySelector('#d-send');
    send.querySelector('.send').onclick = (e) => {
      const b = e.currentTarget;
      const on = b.classList.toggle('stop');
      send.querySelector('.breath').hidden = !on;
      b.setAttribute('aria-label', on ? L('停止生成', 'Stop generating') : L('发送', 'Send'));
    };

    // Scroll-edge fades.
    const fade = root.querySelector('#d-fade');
    const edge = css('--edge-fade');
    const upd = () => {
      fade.style.setProperty('--ft', fade.scrollTop > 1 ? edge : '0px');
      fade.style.setProperty('--fb', fade.scrollTop + fade.clientHeight < fade.scrollHeight - 1 ? edge : '0px');
    };
    fade.onscroll = upd;
    upd();

    // Loading rhythm: delay before showing, minimum once shown.
    const load = root.querySelector('#d-load');
    const box = load.querySelector('.load-box'), log = load.querySelector('.load-log');
    load.querySelectorAll('[data-ms]').forEach((b) => (b.onclick = () => {
      const took = +b.dataset.ms, t0 = performance.now();
      let shownAt = null;
      box.innerHTML = '';
      log.textContent = '';
      const showTimer = setTimeout(() => { shownAt = performance.now(); box.innerHTML = '<div class="sk" style="width:92%"></div><div class="sk" style="width:80%"></div><div class="sk" style="width:55%"></div>'; }, ms('--loading-delay'));
      setTimeout(() => {
        clearTimeout(showTimer);
        const wait = shownAt ? Math.max(0, ms('--loading-min') - (performance.now() - shownAt)) : 0;
        setTimeout(() => {
          box.innerHTML = `<p style="font-size:15px;line-height:24px">${L('<em>显著的</em>：最容易被注意到的。', '<em>Salient</em>: most noticeable.')}</p>`;
          log.textContent = shownAt
            ? L(`请求 ${took}ms · 骨架在 ${Math.round(shownAt - t0)}ms 出现，停留 ${Math.round(performance.now() - shownAt)}ms`, `Request ${took}ms · skeleton at ${Math.round(shownAt - t0)}ms, held ${Math.round(performance.now() - shownAt)}ms`)
            : L(`请求 ${took}ms · 无加载状态`, `Request ${took}ms · no loading state shown`);
        }, wait);
      }, took);
    }));

    // Undo toast.
    const toastHost = root.querySelector('#d-toast');
    const goBtn = toastHost.querySelector('[data-go]');
    goBtn.onclick = () => {
      toastHost.innerHTML = `<div class="d-toast" role="status">${L('已删除 1 条高亮', 'Highlight deleted')}<button class="undo">${L('撤销', 'Undo')}</button><span class="timer"></span></div>`;
      const t = toastHost.querySelector('.d-toast');
      const restore = (msg) => { toastHost.innerHTML = `<span class="quiet sm">${msg}</span> `; toastHost.append(goBtn); };
      t.querySelector('.undo').onclick = () => restore(L('已撤销。', 'Restored.'));
      t.querySelector('.timer').addEventListener('animationend', () => restore(L('5 秒后已正式删除。', 'Deleted for good after 5 seconds.')));
    };

    simulateMore();
  }

  // Applies the real @media (prefers-contrast: more) rules from tokens.next.css to the right-hand sample.
  function simulateMore() {
    const el = document.querySelector('#d-sim [data-more]');
    if (!el) return;
    el.removeAttribute('style');
    const theme = el.closest('.app-shell').dataset.theme;
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (!(r instanceof CSSMediaRule) || !r.conditionText.includes('prefers-contrast: more')) continue;
        for (const inner of r.cssRules) {
          const sel = inner.selectorText ?? '';
          const applies = sel === ':root' || sel === '.app-shell[data-design="next"]' || sel === `.app-shell[data-design="next"][data-theme="${theme}"]`;
          if (!applies) continue;
          for (const prop of inner.style) el.style.setProperty(prop, inner.style.getPropertyValue(prop));
        }
      }
    }
  }

  window.P16Details = { section, wire };
})();
