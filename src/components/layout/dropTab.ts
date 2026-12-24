import { EASING } from '../../utils/motionTokens';
import { animateMotion } from '../../utils/slidingIndicator';

/**
 * Phase 30 Wave B · a closed tab falls away from its old place, under the ones that close the gap. Call it while the tab is
 * still in the row, and what it returns once React has let go of the tab and the row is in its new state.
 */
export function dropTab(tab: HTMLElement, row: HTMLElement) {
  const from = row.getBoundingClientRect();
  const { left, top, width } = tab.getBoundingClientRect();
  const { opacity } = getComputedStyle(tab);
  return () => {
    if (!row.isConnected || tab.isConnected) return;
    const layer = document.createElement('div');
    layer.className = 'document-tab-leaving';
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    // As wide as what's in view, so it never makes the row scroll further.
    Object.assign(layer.style, { left: `${row.scrollLeft}px`, width: `${row.clientWidth}px` });
    // No longer the selected one: the row never shows two.
    delete tab.dataset.flipKey;
    delete tab.dataset.connected;
    tab.dataset.active = 'false';
    Object.assign(tab.style, { position: 'absolute', left: `${left - from.left}px`, top: `${top - from.top}px`, width: `${width}px`, opacity: '0' });
    layer.append(tab);
    row.prepend(layer);
    const done = () => layer.remove();
    const motion = animateMotion(tab, [{ opacity, transform: 'none' }, { opacity: 0, transform: 'translateY(4px)' }], 1, EASING.exit);
    if (motion) void motion.finished.then(done, done);
    else done();
  };
}
