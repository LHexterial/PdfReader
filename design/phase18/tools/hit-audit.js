/*
 * Phase 18 hit-target audit. Paste into the browser console on the running app (npm run dev), or run it
 * with the Claude browser's javascript tool. Lists every visible control whose clickable box, including a
 * .hit extension, is under the target in either direction, and outlines each one on the page.
 * Run it again with menus, popovers and each Settings pane open.
 */
(() => {
  const target = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hit-min')) || 32;
  const selector = 'button, [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="option"], [role="switch"], a[href], input, select, summary';
  const hitBox = (element) => {
    const box = element.getBoundingClientRect();
    const before = getComputedStyle(element, '::before');
    if (before.content === 'none' || before.position !== 'absolute') return box;
    const inset = (side) => Math.min(0, Number.parseFloat(before[side]) || 0);
    return { width: box.width - inset('left') - inset('right'), height: box.height - inset('top') - inset('bottom') };
  };
  const rows = [...document.querySelectorAll(selector)]
    .filter((element) => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden')
    .map((element) => ({ element, box: hitBox(element) }))
    .filter(({ box }) => box.width < target || box.height < target)
    .map(({ element, box }) => {
      element.style.outline = '1.5px dashed #c0603c';
      return {
        label: (element.getAttribute('aria-label') || element.textContent || element.type || '').trim().slice(0, 40),
        className: String(element.className?.baseVal ?? element.className).slice(0, 48),
        size: `${Math.round(box.width)} × ${Math.round(box.height)}`,
      };
    });
  console.table(rows);
  return rows;
})();
