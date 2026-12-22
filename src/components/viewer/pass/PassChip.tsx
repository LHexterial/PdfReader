import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown } from 'lucide-react';
import { annotationColorOptions } from '../../../core/pdf/annotationStyles';
import { annotationColorLabel, useI18n } from '../../../i18n';
import { useColorMeanings, useColorName } from '../../../store/meaningsView';
import { useOnceHint } from '../../../store/onceHints';
import { endPass, setPassColors, usePassColors, usePassEmpty, usePassing, usePassStop } from '../../../store/passView';
import { useAnnotationStore } from '../../../store/useAnnotationStore';
import { useOptionalHistoryActions } from '../../../store/useHistoryStore';
import type { AnnotationColor } from '../../../types';
import { Presence } from '../../../utils/presence';
import { getActiveReader } from '../../../utils/readerDom';
import { ColorDot } from '../../annotations/ColorDot';
import { MenuCheckSlot, Popover } from '../../layout/controls';
import { announce } from '../skim/session';
import { getPassPlan, subscribePassPlan } from './passSession';
import './pass.css';

/** Phase 28 W4 · second pass in the tool chip's slot: position, colour filter, the current mark's comment. */
export function PassChip({ documentId, paneId }: { documentId: string; paneId: string }) {
  const passing = usePassing(paneId);
  const empty = usePassEmpty(paneId);
  return passing ? <Status documentId={documentId} paneId={paneId} /> : empty ? <Empty /> : null;
}

function Empty() {
  const { t } = useI18n();
  useEffect(() => announce(t('pass.empty')), [t]);
  return <Presence show><div className="tool-mode-chip pass-chip" data-empty>{t('pass.empty')}</div></Presence>;
}

function Status({ documentId, paneId }: { documentId: string; paneId: string }) {
  const { t } = useI18n();
  const hint = useOnceHint('pass');
  const history = useOptionalHistoryActions();
  const plan = useSyncExternalStore(subscribePassPlan, getPassPlan);
  const { annotations } = useAnnotationStore();
  const stopId = usePassStop(paneId);
  const total = plan?.stops.length ?? 0;
  const index = plan ? plan.stops.findIndex(({ id }) => id === stopId) : -1;
  const stop = plan?.stops[index];
  const n = index < 0 ? plan?.behind ?? 0 : index + 1;
  const [message, setMessage] = useState('');

  useEffect(() => {
    // The first pass explains Space and Esc, once.
    if (hint.show) {
      setMessage(t('pass.hint'));
      history?.showToast({ key: 'pass.hint' });
      hint.spend();
    } else setMessage(t('pass.on'));
    return () => announce(t('pass.off'));
    // Announced once per pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const note = stop && annotations.find(({ id }) => id === stop.id);
  const text = (note?.quote || note?.comment || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const reading = plan?.walked && stop ? t('pass.stopAria', { n, total, page: stop.pageNumber, text }) : undefined;

  const comment = stop?.comment?.trim().split('\n')[0];
  return <Presence show>
    <div className="tool-mode-chip pass-chip" role="group" aria-label={t('pass.start')}>
      <span className="pass-count">{!plan ? t('pass.start') : total ? t('pass.chip', { n, total }) : t('pass.emptyFiltered')}</span>
      <span className="visually-hidden" role="status" aria-live="polite">{reading ?? message}</span>
      <ColorFilter documentId={documentId} />
      <button type="button" className="button" aria-keyshortcuts="Escape" onClick={endPass}>{t('pass.leave')}</button>
      {comment && <span className="pass-note" key={stop!.id} dir="auto">{comment}</span>}
    </div>
  </Presence>;
}

function ColorFilter({ documentId }: { documentId: string }) {
  const { locale, t } = useI18n();
  const colors = usePassColors(documentId);
  const meanings = useColorMeanings();
  const one = colors?.length === 1 ? colors[0] : undefined;
  const shown = one ? meanings[one] ?? annotationColorLabel(locale, one)
    : colors ? t('pass.colorsCount', { count: colors.length }) : t('pass.allColors');
  return <Popover className="pass-filter" label={`${t('pass.filter')} · ${shown}`} trigger={<>
    {one && <ColorDot color={one} decorative />}<span className="pass-filter-name">{shown}</span><ChevronDown />
  </>}>
    {(_dismiss, _trigger, { open }) => <ColorRows documentId={documentId} colors={colors} open={open} />}
  </Popover>;
}

/** Once the menu has closed, the page has the keys again, so Space walks on instead of opening the menu. */
function returnToPage() {
  const { activeElement } = document;
  if (!activeElement || activeElement === document.body || activeElement.closest('.pass-chip')) getActiveReader()?.focus({ preventScroll: true });
}

function ColorRows({ documentId, colors, open }: { documentId: string; colors?: readonly AnnotationColor[]; open: boolean }) {
  const { t } = useI18n();
  const name = useColorName();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!open) returnToPage(); }, [open]);
  // With reduced motion the closed menu is gone at once, and never renders as closed.
  useEffect(() => {
    const row = first.current;
    return () => queueMicrotask(() => { if (!row?.isConnected) returnToPage(); });
  }, []);
  // From "all", a colour shows only itself. More can join it; none, or all five, is "all" again.
  const toggle = (color: AnnotationColor) => {
    const next = annotationColorOptions.filter(option => (colors?.includes(option) ?? false) !== (option === color));
    setPassColors(documentId, next.length && next.length < annotationColorOptions.length ? next : undefined);
  };
  return <>
    <button type="button" ref={first} aria-pressed={!colors} onClick={() => setPassColors(documentId, undefined)}>
      <MenuCheckSlot selected={!colors} />{t('pass.allColors')}
    </button>
    {annotationColorOptions.map(color => <button key={color} type="button" aria-pressed={colors?.includes(color) ?? false}
      onClick={() => toggle(color)}>
      <MenuCheckSlot selected={colors?.includes(color)} /><ColorDot color={color} decorative />{name(color)}
    </button>)}
  </>;
}
