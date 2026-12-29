import { memo, useContext, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { Check, Code, ImageDown, Maximize2, RotateCcw, X } from 'lucide-react';
import { formatSource, readPlate, withPositions, type PlateData } from '../../core/plates/schema';
import { guessable, question, type Guess } from '../../core/plates/guess';
import { fromMermaid } from '../../core/plates/mermaid';
import { copyToClipboard } from '../../utils/clipboard';
import { Presence, useModalDialog } from '../../utils/presence';
import { useTransientState } from '../../utils/useTransientState';
import drafting from '../ornaments/art/loop-drafting.svg?raw';
import { GuessFirst } from '../icons/sheet';
import misprint from '../ornaments/art/spot-misprint.svg?raw';
import type { PlateUI } from '../translation/StudyResult';
import { LinkedContext, LinkEditContext, PlateHostContext, type PlateHost } from './host';
import { plateLabels } from './labels';
import { Controls } from './Controls';
import { Reading } from './Reading';
import './plates.css';

type Props = { ui: PlateUI; source: string; closed: boolean; mermaid: boolean; n: number };

function LargerDialog({ data, sources, open, words, closeLabel, from, IconButton, onClose }: {
  data: PlateData; sources: readonly { page: number }[]; open: (i: number) => void;
  words: (typeof plateLabels)[keyof typeof plateLabels]; closeLabel: string; from: ReactNode;
  IconButton: PlateUI['IconButton']; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useModalDialog(ref);
  return <dialog ref={ref} className="password-dialog plate-larger scroll-area" aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); onClose(); }}
    onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
    onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header className="plate-larger-head">
      <h2 id={titleId}>{data.title}</h2>
      <IconButton label={closeLabel} onClick={onClose}><X /></IconButton>
    </header>
    <div className="plate-larger-body scroll-area">
      <Reading plate={data} sources={sources} open={i => { onClose(); open(i); }} words={words} expanded />
    </div>
    <footer className="plate-foot"><span className="plate-from">{from}</span></footer>
  </dialog>;
}

export default function Plate(props: Props) {
  const host = useContext(PlateHostContext);
  const cited = useContext(props.ui.SourceCiteContext);
  const mine = props.n + ':';
  const linked = useContext(LinkedContext).split(' ').flatMap(part => !props.mermaid && part.startsWith(mine) ? part.slice(mine.length) : []);
  // A stream recreates the contexts on every frame. Only page order affects the drawing.
  const latest = useRef({ host, cited });
  useLayoutEffect(() => { latest.current = { host, cited }; });
  const actions = useMemo(() => ({
    open: (i: number) => latest.current.cited?.open(i),
    onMove: (n, positions) => latest.current.host.onMove?.(n, positions),
    onSource: (n, source, mermaid) => latest.current.host.onSource?.(n, source, mermaid),
    positions: n => latest.current.host.positions?.(n),
    fix: (n, failed) => latest.current.host.onFix!(n, failed),
  } satisfies PlateHost & { open: (i: number) => void; fix: NonNullable<PlateHost['onFix']> }), []);
  return <LinkEditContext value={host.links && { editor: host.links, n: props.n }}><LinkedContext value={` ${linked.join(' ')} `}>
    <Frame {...props} pages={cited?.sources.map(s => s.page).join(',') ?? ''}
      onMove={host.onMove && actions.onMove} onSource={host.onSource && actions.onSource} positions={actions.positions}
      live={host.live} edited={host.edited} open={actions.open} onFix={host.onFix && actions.fix} />
  </LinkedContext></LinkEditContext>;
}

const Frame = memo(function Frame({ ui: { IconButton, Ornament, useI18n, pressPart, release: letGo }, source, closed, mermaid, n, pages, live, edited, open, onFix, onMove, onSource, positions: saved }: Props & {
  pages: string; open: (i: number) => void;
} & PlateHost) {
  const { locale, t } = useI18n();
  const [copied, setCopied] = useTransientState<boolean>();
  const title = locale === 'en' ? 'Flowchart' : '流程图';
  const credit = locale === 'en' ? 'From Mermaid · original colours omitted' : '由 Mermaid 绘制，未采用原配色';
  const w = plateLabels[locale];
  const sources = useMemo(() => pages ? pages.split(',').map(page => ({ page: Number(page) })) : [], [pages]);
  const result = useMemo(() => {
    if (!closed) return;
    if (!mermaid) return readPlate(source, sources);
    const flow = fromMermaid(source, title);
    return flow ? readPlate(JSON.stringify(flow)) : undefined;
  }, [closed, mermaid, source, sources, title]);
  const [preview, setPreview] = useState<PlateData>();
  const [larger, setLarger] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const show = !!preview;
  const [, release] = useReducer(i => i + 1, 0);
  const last = useRef<{ source: string; positions: Record<string, number> } | undefined>(undefined);
  const sent = useRef<string | undefined>(undefined);
  const plate = result?.plate;
  // Reuse the live object on an echo. Undo or a replacement gets its own positions.
  const prior = last.current;
  const memory = !prior && plate?.type === 'function' ? saved?.(n) : undefined;
  const positions = prior && (source === prior.source || source === sent.current) ? prior.positions
    : Object.fromEntries(plate?.type === 'function' ? plate.params.map(p => [p.id, memory?.[p.id] ?? p.at]) : []);
  useLayoutEffect(() => {
    if (prior?.source !== source) sent.current = undefined;
    last.current = plate ? { source, positions } : undefined;
  });
  function commit() {
    sent.current = withPositions(source, positions);
    release();
    onMove?.(n, { ...positions });
  }
  const [fix, setFix] = useState<'waiting' | 'failed'>();
  const [image, setImage] = useState<'saving' | 'saved' | 'failed'>();
  useLayoutEffect(() => {
    if (image !== 'saved') return;
    const timer = setTimeout(() => setImage(undefined), 1600);
    return () => clearTimeout(timer);
  }, [image]);
  async function saveImage(data: PlateData, foot: string) {
    if (image === 'saving') return;
    const snapshot = { ...positions };
    setImage('saving');
    try {
      const [{ plateImage }, { pdfStem, shareOrDownloadFile }] = await Promise.all([
        import('../../core/plates/image'), import('../../utils/download'),
      ]);
      const blob = await plateImage(data, { positions: snapshot, foot, words: w, sources });
      const result = await shareOrDownloadFile(pdfStem(data.title) + '.png', blob, 'image/png');
      setImage(result === 'cancelled' ? undefined : 'saved');
    } catch { setImage('failed'); }
  }
  const frame = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(!closed);
  useLayoutEffect(() => {
    const arriving = wasOpen.current && closed && live && result?.plate;
    wasOpen.current = !closed;
    if (!arriving) return;
    const node = frame.current!;
    node.dataset.print = '';
    const clear = () => { delete node.dataset.print; };
    const timer = setTimeout(clear, 4000);
    const ended = () => {
      if (!node.getAnimations?.({ subtree: true }).some(a => a.playState === 'running')) clear();
    };
    node.addEventListener('animationend', ended);
    return () => { clearTimeout(timer); node.removeEventListener('animationend', ended); clear(); };
  }, [closed, result]);

  // Only here, for as long as the plate is in view: never saved, sent or tracked.
  const [guess, setGuess] = useState<Guess & { of: string }>();
  const guessed = guess && plate && question(plate) === guess.of ? guess : undefined;

  const [draft, setDraft] = useState<{ source: string; text: string }>();
  const copySource = mermaid && <button className="button secondary" type="button"
    onClick={async () => setCopied(await copyToClipboard(source), true)}>
    {t(copied === undefined ? 'app.copy' : copied ? 'app.copied' : 'app.clipboardUnavailable')}
  </button>;
  if (mermaid && !plate && !show) return <>
    <pre className="scroll-area" tabIndex={0}><code>{source}</code></pre>{copySource}
  </>;
  function code(editable = true) {
    if (!editable || !onSource) {
      const text = plate?.type === 'function' ? withPositions(source, positions) : source;
      return <pre className="plate-source scroll-area" tabIndex={0} aria-label={w.sourceField}>{mermaid ? text : formatSource(text)}</pre>;
    }
    return <textarea className="plate-source scroll-area" aria-label={w.sourceField} spellCheck={false}
      value={draft?.source === source ? draft.text : mermaid ? source : formatSource(source)} onChange={e => {
        const text = e.target.value;
        setCopied(undefined);
        setDraft({ source: mermaid ? text : text.trim(), text });
        onSource(n, text, mermaid);
      }} />;
  }
  function body() {
    if (!show && (!result || (result.problems && (live || fix === 'waiting')))) return <div className="plate-wait" role="status">
      <Ornament name="loop-drafting" svg={drafting} />{closed ? w.correcting : w.drawing}
    </div>;
    if (result?.later && !show) return <><p className="plate-note">{result.later === 'version' ? w.newer : w.laterType}</p>{code(false)}</>;
    if (result?.problems && !show) {
      const { problems } = result;
      return <>
        <div className="plate-failed">
          <Ornament name="spot-misprint" svg={misprint} />
          <div><p>{edited ? w.failedOwn : w.failed}</p>
            {onFix && <button type="button" className="button secondary" onClick={async () => {
              setFix('waiting');
              try { setFix(await onFix(n, { source, problems }) ? undefined : 'failed'); }
              catch { setFix('failed'); }
            }}>{w.fix}</button>}
            {fix === 'failed' && <p role="alert">{w.uncorrected}</p>}
          </div>
        </div>
        <details className="plate-more"><summary>{w.reasons}</summary>
          <ul>{problems.map((problem, i) => <li key={i}>{problem}</li>)}</ul>{code()}
        </details>
      </>;
    }
    const data = plate ?? preview!;
    const isDiagram = data.type === 'flow' || data.type === 'concept' || data.type === 'svg';
    const example = data.type === 'chart' || data.type === 'function' ? w.example : w.illustration;
    const scale = data.type === 'timeline' && data.notToScale ? ' · ' + w.notToScale : '';
    const [before, after] = w.from.split('{pages}');
    const pages = new Map<number, number>();
    for (const i of data.cites) if (sources[i] && !pages.has(sources[i].page)) pages.set(sources[i].page, i);
    const renderFrom = (jump: (i: number) => void) => <>{mermaid ? credit : data.origin === 'paper' ? <>
      {before}{[...pages].map(([page, i]) => <button type="button" className="page-cite" key={page}
        onClick={() => jump(i)}>p. {page}</button>)}{after}{data.approximate && ' · ' + w.approximate}
    </> : example}{scale}{edited && ' · ' + w.edited}</>;
    const closeLarger = () => setLarger(false);
    return <>
      <h4 className="plate-title">{data.title}</h4>
      {show ? <div className="plate-body" data-swapped="">
        {code()}{copySource}
        <ul className="plate-problems" role="status">
          {result?.problems?.map((problem, i) => <li key={i}>{problem}</li>)}
          {result?.later && <li>{result.later === 'version' ? w.newer : w.laterType}</li>}
        </ul>
      </div> : <Reading plate={data} sources={sources} open={open} words={w} positions={positions}
        guess={guessed} onGuess={next => setGuess({ ...next, of: question(data) })}
        controls={data.type === 'function' && data.params.length ? (scene, refresh) =>
          <Controls params={data.params} positions={positions} scene={scene} refresh={refresh} commit={commit} /> : undefined} />}
      <div className="plate-foot">
        <span className="plate-from">{renderFrom(open)}</span>
        <span className="plate-tools" role="group" aria-label={w.tools}>
          {!show && data.type === 'function' && data.params.length > 0 &&
            <IconButton data-tool="reset" data-idle="" label={w.reset}><RotateCcw /></IconButton>}
          {!show && guessable(data) &&
            <IconButton data-tool="guess" label={w.guess} aria-pressed={!!guessed} onClick={e => {
              setGuess(guessed ? undefined : { shown: false, of: question(data) });
              // From the keyboard, on to the first point.
              if (!guessed && !e.detail) requestAnimationFrame(() => frame.current?.querySelector<HTMLElement>('.plate-grip input')?.focus());
            }}><GuessFirst /></IconButton>}
          {!show && isDiagram &&
            <IconButton label={w.larger} disabled={!plate} aria-haspopup="dialog" onClick={e => {
              returnFocus.current = e.currentTarget;
              setLarger(true);
            }}><Maximize2 /></IconButton>}
          <IconButton label={show ? w.drawingBack : w.source} aria-pressed={show} onClick={() => {
            setDraft(undefined);
            setLarger(false);
            setPreview(show ? undefined : plate);
          }}><Code /></IconButton>
          <IconButton data-tool="image" label={image === 'saved' ? w.imageSaved : w.image}
            disabled={!plate || image === 'saving'} onClick={() => {
              const foot = mermaid ? credit : data.origin === 'paper'
                ? before + [...pages.keys()].map(p => 'p. ' + p).join(', ') + after + (data.approximate ? ' · ' + w.approximate : '')
                : example;
              void saveImage(data, foot + scale);
            }}>{image === 'saved' ? <Check /> : <ImageDown />}</IconButton>
        </span>
      </div>
      <Presence show={larger && !show && !!plate && isDiagram} onExited={() => {
        returnFocus.current?.focus();
        returnFocus.current = null;
      }}>
        {plate && isDiagram && <LargerDialog data={plate} sources={sources} open={open} words={w}
          closeLabel={t('app.close')} from={renderFrom(i => { closeLarger(); open(i); })}
          IconButton={IconButton} onClose={closeLarger} />}
      </Presence>
      <span className="visually-hidden" role="status">{image === 'saved' && w.imageSaved}</span>
      {image === 'failed' && <p className="plate-note" role="alert">{w.imageFailed}</p>}
    </>;
  }
  return <div ref={frame} className="plate" data-n={mermaid ? undefined : n} onClick={e => pressPart(e.target as Element)}
    onKeyDownCapture={e => { if (e.key === 'Escape' && letGo(e.currentTarget)) e.stopPropagation(); }} role={plate && 'figure'} aria-label={plate?.title} data-type={plate?.type}>{body()}</div>;
});
