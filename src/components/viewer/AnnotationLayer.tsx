import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { MessageSquare } from 'lucide-react';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { useI18n } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { useAreaRecognition } from '../../store/useAreaRecognition';
import type { AnnotationColor, NormalizedRect } from '../../types';
import { normalizeSelectionRect } from '../../utils/selection';
import { IconButton } from '../layout/controls';
import { rectStyle } from './overlayPosition';

interface LayerProps {
  documentId: string;
  pageNumber: number;
  rotation: number;
}

export function AnnotationLayer({ documentId, pageNumber, rotation }: LayerProps) {
  const { t } = useI18n();
  const { documentId: currentId, annotations, activeTool, ready, activeColor, focusedAnnotationId, focusSequence } =
    useAnnotationStore();
  const actions = useAnnotationActions();
  const edit = useAnnotationEditor();
  const recognizeArea = useAreaRecognition();
  const placementKind = activeTool === 'area-ai' ? 'area' : activeTool;
  if (currentId !== documentId) return null;
  const notes = annotations.filter((note) => note.pageNumber === pageNumber);
  return <>
    <div className="annotation-layer" data-rotation={rotation} aria-hidden="true">
      {notes.flatMap((note) => note.rects.map((rect, i) => {
        const box = denormalizeRect(rect, rotation);
        return <div className={`annotation-mark mark-${note.kind}`} data-color={note.color}
          key={`${note.id}:${i}`} style={rectStyle(box)}>
          {note.id === focusedAnnotationId && <div className="overlay-pulse" key={focusSequence} />}
        </div>;
      }))}
    </div>
    <div className="annotation-markers">
      {notes.map((note) => {
        if (!(note.kind === 'note' || note.comment.trim()) || !note.rects[0]) return null;
        const { x, y, width } = denormalizeRect(note.rects[0], rotation);
        return <IconButton key={note.id} className="annotation-marker" data-color={note.color}
          style={{ left: `clamp(10px, ${(x + width) * 100}%, calc(100% - 10px))`,
            top: `clamp(10px, ${y * 100}%, calc(100% - 10px))` }}
          label={note.kind === 'note' ? t('annot.editSticky') : t('annot.editComment')}
          tabIndex={activeTool === 'select' ? undefined : -1} onClick={() => edit(note)}><MessageSquare /></IconButton>;
      })}
    </div>
    {ready && placementKind !== 'select' && <PagePlacement key={activeTool} tool={placementKind} color={activeColor}
      rotation={rotation} onPlace={(rect) => {
        actions.setTool('select');
        void actions.create({
          documentId, pageNumber, kind: placementKind, color: activeColor, rects: [rect], quote: '', comment: '',
        }).then((record) => {
          if (!record) return;
          if (activeTool === 'area-ai') {
            if (actions.getSnapshot().documentId === documentId) recognizeArea(record);
          } else edit(record);
        });
      }} />}
  </>;
}

interface Point { x: number; y: number }

function pointerPosition(event: PointerEvent<HTMLElement>, bounds: DOMRect): Point {
  return {
    x: Math.max(0, Math.min(event.clientX - bounds.left, bounds.width)),
    y: Math.max(0, Math.min(event.clientY - bounds.top, bounds.height)),
  };
}

function between(start: Point, end: Point) {
  return {
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y),
    bottom: Math.max(start.y, end.y),
  };
}

function PagePlacement({ tool, color, rotation, onPlace }: {
  tool: 'area' | 'note';
  color: AnnotationColor;
  rotation: number;
  onPlace: (rect: NormalizedRect) => void;
}) {
  const drag = useRef<{ start: Point; pointerId: number } | null>(null);
  const [preview, setPreview] = useState<NormalizedRect>();
  const cancel = () => {
    drag.current = null;
    setPreview(undefined);
  };
  return <div className="annotation-placement" data-tool={tool} data-color={color}
    onPointerDown={(event) => {
      if (event.button !== 0 || drag.current) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      window.getSelection()?.removeAllRanges();
      drag.current = { start: pointerPosition(event, bounds), pointerId: event.pointerId };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (tool !== 'area' || !drag.current || event.pointerId !== drag.current.pointerId) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const area = between(drag.current.start, pointerPosition(event, bounds));
      setPreview({ x: area.left, y: area.top, width: area.right - area.left, height: area.bottom - area.top });
    }}
    onPointerUp={(event) => {
      if (!drag.current || event.pointerId !== drag.current.pointerId) return;
      const { start } = drag.current;
      cancel();
      const bounds = event.currentTarget.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const end = pointerPosition(event, bounds);
      const area = between(start, end);
      if (tool === 'area' && (area.right - area.left < 4 || area.bottom - area.top < 4)) return;
      if (tool === 'note' && Math.hypot(end.x - start.x, end.y - start.y) > 8) return;
      const local = tool === 'area' ? area : between(end, end);
      onPlace(normalizeSelectionRect({
        left: local.left + bounds.left, right: local.right + bounds.left,
        top: local.top + bounds.top, bottom: local.bottom + bounds.top,
      }, bounds, rotation));
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {preview && <div className="annotation-preview"
      style={{ left: preview.x, top: preview.y, width: preview.width, height: preview.height }} />}
  </div>;
}
