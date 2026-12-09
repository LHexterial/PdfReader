import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Highlighter, LoaderCircle, MousePointer2, Redo2, SquareDashed, StickyNote, Undo2 } from 'lucide-react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { annotationColorLabel, formatLocalizedMessage, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationTool } from '../../types';
import { platformShortcut } from '../../utils/platformKeys';
import { InlineGloss, RegionRecognize } from '../icons';
import { IconButton, MenuCheckSlot, MenuSwitch, Popover } from '../layout/controls';
import { ColorDot } from './ColorDot';

export const annotationToolLabels = {
  select: 'annot.toolSelect', area: 'annot.toolArea', 'area-ai': 'phase7.areaTool', note: 'annot.toolNote',
} satisfies Record<AnnotationTool, MessageKey>;
const tools = { area: SquareDashed, 'area-ai': RegionRecognize, note: StickyNote };
const toolIds = Object.keys(tools) as (keyof typeof tools)[];

export function AnnotationTools({ opened, focused = false }: { opened: OpenDocument; focused?: boolean }) {
  const { locale, t } = useI18n();
  const { activeTool, activeColor, ready, exporting, exportFeedback, error } = useAnnotationStore();
  const annotations = useAnnotationActions();
  const history = useOptionalHistoryActions();
  const { canUndo, canRedo, busy, undoLabel, redoLabel } = useHistoryStore();
  const { showInlineGloss } = useVocabStore();
  const vocab = useVocabActions();
  const root = useRef<HTMLDivElement>(null);
  const [statusHost, setStatusHost] = useState<Element>();
  useLayoutEffect(() => {
    setStatusHost(root.current?.closest('.app-shell') ?? document.body);
  }, []);
  const toggleGloss = () => vocab.setInlineGloss(!showInlineGloss);
  const exportPdf = () => void annotations.exportPdf(opened);
  const ExportIcon = exporting ? LoaderCircle : Download;
  const status = exporting ? t('annot.exportingPdf') : exportFeedback ? t(exportFeedback)
    : error && formatLocalizedMessage(t, error);
  const historyButtons = [
    { direction: 'undo', Icon: Undo2, disabled: !canUndo || busy, action: undoLabel,
      label: t('history.undo'), titleKey: 'history.undoTitle', hint: platformShortcut('Ctrl / ⌘ + Z'), keys: 'Control+Z Meta+Z' },
    { direction: 'redo', Icon: Redo2, disabled: !canRedo || busy, action: redoLabel,
      label: t('history.redo'), titleKey: 'history.redoTitle', hint: platformShortcut('Ctrl / ⌘ + Shift + Z'), keys: 'Control+Shift+Z Meta+Shift+Z Control+Y' },
  ] as const;
  const historyTitle = ({ action, label, titleKey, hint }: typeof historyButtons[number]) =>
    `${action ? t(titleKey, { action: t(action.key, action.params) }) : label} (${hint})`;
  async function replay(direction: 'undo' | 'redo') {
    await annotations.flushComments(opened.docMeta.id);
    await history?.[direction](opened.docMeta.id);
  }
  function lockTool(id: AnnotationTool) {
    annotations.setTool(id);
    annotations.setToolLocked(true);
  }
  const colorLabel = t('annot.activeColor', { color: annotationColorLabel(locale, activeColor) });
  const colors = (dismiss?: () => void) => annotationColorOptions.map((color) => <ColorDot key={color}
    color={color} disabled={!ready} aria-pressed={activeColor === color}
    onClick={() => { annotations.setColor(color); dismiss?.(); }} />);

  return <div className="top-annotation-tools" ref={root} role="group" aria-label={t('annot.toolsGroup')}>
    <div className="toolbar-history-actions">
      {historyButtons.map((button) => <IconButton key={button.direction} label={button.label}
        title={historyTitle(button)} aria-keyshortcuts={button.keys} disabled={button.disabled}
        onClick={() => void replay(button.direction)}><button.Icon /></IconButton>)}
      <span className="toolbar-divider" aria-hidden="true" />
    </div>
    <IconButton label={t(annotationToolLabels.select)} disabled={!ready} aria-pressed={activeTool === 'select'}
      onClick={() => annotations.setTool('select')}><MousePointer2 /></IconButton>
    <div className="wide-annotation-tools">
      {toolIds.map((id) => {
        const Icon = tools[id];
        return <IconButton key={id} label={t(annotationToolLabels[id])} disabled={!ready || focused}
          aria-pressed={activeTool === id} onClick={() => annotations.setTool(id)}
          onDoubleClick={() => lockTool(id)}><Icon /></IconButton>;
      })}
      <Popover className="annotation-color-menu" label={colorLabel} trigger={<ColorDot color={activeColor} decorative />}>
        {(dismiss) => <div className="toolbar-colors">{colors(dismiss)}</div>}
      </Popover>
      <span className="toolbar-divider" aria-hidden="true" />
      <IconButton label={t('annot.inlineGloss')} aria-pressed={showInlineGloss} onClick={toggleGloss}><InlineGloss /></IconButton>
      <IconButton label={t('annot.exportPdf')} disabled={!ready || exporting} onClick={exportPdf}>
        <ExportIcon className={exporting ? 'spinner' : undefined} />
      </IconButton>
    </div>
    <Popover label={t('annot.toolsGroup')} className="compact-annotation-tools"
      trigger={<Highlighter data-active={activeTool !== 'select' || showInlineGloss} />}>
      {(dismiss) => <>
        {toolIds.map((id) => {
          const Icon = tools[id];
          return <button type="button" key={id} disabled={!ready || focused} aria-pressed={activeTool === id}
            onClick={() => {
              annotations.setTool(id);
              dismiss();
            }}>
            <Icon />{t(annotationToolLabels[id])}
            <span className="action-end"><MenuCheckSlot selected={activeTool === id} /></span>
          </button>;
        })}
        <div className="toolbar-colors" role="group" aria-label={colorLabel}>{colors()}</div>
        <button type="button" aria-pressed={showInlineGloss} onClick={() => { toggleGloss(); dismiss(); }}>
          <InlineGloss /> {t('annot.inlineGloss')}
          <span className="action-end"><MenuSwitch on={showInlineGloss} /></span>
        </button>
        <button type="button" disabled={!ready || exporting} onClick={() => { exportPdf(); dismiss(); }}>
          <ExportIcon /> {t('annot.exportPdf')}
        </button>
      </>}
    </Popover>
    {status && statusHost && createPortal(<div className="annotation-export-status" role="status" key={status}>{status}</div>, statusHost)}
  </div>;
}

/** How close (px) to the bottom of the reading area the pointer must come to bring a faded pill back. */
const PILL_REVEAL_DISTANCE = 96;

/**
 * The floating annotation pill (Phase 16 §2.5.2), centred at the bottom of the reading area. It fades out while the
 * reading lamp, focus mode or auto-scroll is on, and comes back when the pointer nears the bottom or a key moves focus in.
 */
export function AnnotationPill({ opened, quiet, focused }: { opened: OpenDocument; quiet: boolean; focused: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    setNear(false);
    if (!quiet) return;
    let frame = 0;
    let y = 0;
    const onMove = (event: PointerEvent) => {
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const host = root.current?.parentElement?.getBoundingClientRect();
        setNear(Boolean(host && y <= host.bottom && y > host.bottom - PILL_REVEAL_DISTANCE));
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [quiet]);
  return <div className="annotation-pill" ref={root} data-quiet={(quiet && !near) || undefined}>
    <AnnotationTools opened={opened} focused={focused} />
  </div>;
}
