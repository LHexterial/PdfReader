import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { clampSidebarWidth, SIDEBAR_WIDTHS } from '../../store/readerState';
import { ResizeHandle } from '../icons/phase17';

export function SidebarResizeHandle({ side, width, onResize }: {
  side: keyof typeof SIDEBAR_WIDTHS;
  width: number;
  onResize: (width: number) => void;
}) {
  const { t } = useI18n();
  const { min, max, defaultWidth } = SIDEBAR_WIDTHS[side];
  const property = `--${side}-resize-width`;
  const direction = side === 'left' ? 1 : -1;
  const drag = useRef<{ pointerId: number; x: number; width: number; workspace: HTMLElement }>(undefined);
  const [preview, setPreview] = useState<number>();

  useEffect(() => () => { drag.current?.workspace.style.removeProperty(property); }, [property]);

  function clearDrag() {
    drag.current?.workspace.style.removeProperty(property);
    drag.current = undefined;
    setPreview(undefined);
  }

  return <div className="sidebar-resize-handle" role="separator" tabIndex={0} data-side={side}
    aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={preview ?? width}
    aria-controls={side === 'left' ? 'navigation-sidebar' : 'reader-inspector'}
    aria-label={t(side === 'left' ? 'nav.resize' : 'inspector.resize')}
    onPointerDown={(event) => {
      if (event.button !== 0 || drag.current) return;
      const workspace = event.currentTarget.closest<HTMLElement>('.workspace');
      if (!workspace) return;
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { pointerId: event.pointerId, x: event.clientX, width, workspace };
    }} onPointerMove={(event) => {
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      const next = clampSidebarWidth(side, start.width + direction * (event.clientX - start.x));
      start.workspace.style.setProperty(property, `${next}px`);
      setPreview(next);
    }} onPointerUp={(event) => {
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      const next = clampSidebarWidth(side, start.width + direction * (event.clientX - start.x));
      clearDrag();
      onResize(next);
    }} onPointerCancel={(event) => {
      if (drag.current?.pointerId === event.pointerId) clearDrag();
    }} onLostPointerCapture={(event) => {
      if (drag.current?.pointerId === event.pointerId) clearDrag();
    }} onDoubleClick={() => onResize(defaultWidth)} onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || drag.current) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      onResize(clampSidebarWidth(side, width + direction * (event.key === 'ArrowRight' ? 16 : -16)));
    }}>
    <ResizeHandle className="resize-grip" aria-hidden="true" />
  </div>;
}
