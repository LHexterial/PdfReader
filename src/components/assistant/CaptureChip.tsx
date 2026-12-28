import { useI18n } from '../../i18n';

/** Capturing an area for a question: the same chip every other placement tool shows over the desk. */
export default function CaptureChip({ cancel }: { cancel: () => void }) {
  const zh = useI18n().locale === 'zh-CN';
  const hint = zh ? '在页面上拖动，框选要提问的区域' : 'Drag around the part to ask about';
  return <div className="tool-mode-chip" role="group" aria-label={hint}>
    <span className="tool-mode-chip-label" role="status">{hint}</span>
    <button type="button" className="button" aria-keyshortcuts="Escape" onClick={cancel}>{zh ? '取消' : 'Cancel'}</button>
  </div>;
}
