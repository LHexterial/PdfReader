import { useEffect } from 'react';
import type { RefObject } from 'react';
import { getAutoScroll } from './autoScrollState';

const BUTTONS = 'button, a, [role="button"]';
const SPACE_CONTROLS = `input, textarea, select, [contenteditable], ${BUTTONS}`;

function isDialogControl(target: EventTarget | null) {
  return target instanceof Element && target.closest(BUTTONS)?.closest('dialog[open]');
}

export function useHandPan(root: RefObject<HTMLElement | null>, enabled: boolean, onStart: () => void) {
  useEffect(() => {
    const node = root.current;
    if (!enabled || !node) return;
    const reader = node;

    let spaceHeld = false;
    let drag: { id: number; x: number; y: number; left: number; top: number } | undefined;

    function updateCursor() {
      if (drag) reader.dataset.pan = 'grabbing';
      else if (spaceHeld) reader.dataset.pan = 'grab';
      else delete reader.dataset.pan;
    }

    function keyDown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey
        || event.defaultPrevented || getAutoScroll().active
        || (event.target instanceof Element && event.target.closest(SPACE_CONTROLS))
        || document.activeElement?.closest(SPACE_CONTROLS) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      spaceHeld = true;
      updateCursor();
    }

    function keyUp(event: KeyboardEvent) {
      if (event.code !== 'Space') return;
      spaceHeld = false;
      updateCursor();
    }

    function pointerDown(event: PointerEvent) {
      if (drag || !(event.button === 0 && spaceHeld
        || event.button === 1 && !isDialogControl(event.target))) return;
      event.preventDefault();
      event.stopPropagation();
      onStart();
      drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY, left: reader.scrollLeft, top: reader.scrollTop,
      };
      updateCursor();
      try {
        reader.setPointerCapture?.(event.pointerId);
      } catch {
        // Document listeners also track drags when pointer capture is unavailable.
      }
    }

    function pointerMove(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      event.preventDefault();
      reader.scrollLeft = drag.left + drag.x - event.clientX;
      reader.scrollTop = drag.top + drag.y - event.clientY;
    }

    function endDrag() {
      const pointerId = drag?.id;
      drag = undefined;
      if (pointerId !== undefined && reader.hasPointerCapture?.(pointerId)) {
        reader.releasePointerCapture(pointerId);
      }
      updateCursor();
    }

    function pointerEnd(event: PointerEvent) {
      if (drag && event.pointerId === drag.id) endDrag();
    }

    function blur() {
      spaceHeld = false;
      endDrag();
    }

    function preventMiddleDefault(event: MouseEvent) {
      if (event.button === 1 && !isDialogControl(event.target)) event.preventDefault();
    }

    document.addEventListener('keydown', keyDown);
    document.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    reader.addEventListener('pointerdown', pointerDown, true);
    reader.addEventListener('mousedown', preventMiddleDefault);
    reader.addEventListener('auxclick', preventMiddleDefault);
    reader.addEventListener('lostpointercapture', pointerEnd);
    document.addEventListener('pointermove', pointerMove, true);
    document.addEventListener('pointerup', pointerEnd, true);
    document.addEventListener('pointercancel', pointerEnd, true);
    return () => {
      blur();
      document.removeEventListener('keydown', keyDown);
      document.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      reader.removeEventListener('pointerdown', pointerDown, true);
      reader.removeEventListener('mousedown', preventMiddleDefault);
      reader.removeEventListener('auxclick', preventMiddleDefault);
      reader.removeEventListener('lostpointercapture', pointerEnd);
      document.removeEventListener('pointermove', pointerMove, true);
      document.removeEventListener('pointerup', pointerEnd, true);
      document.removeEventListener('pointercancel', pointerEnd, true);
    };
  }, [root, enabled, onStart]);
}
