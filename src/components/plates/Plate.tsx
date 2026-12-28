import { memo, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Code } from 'lucide-react';
import { formatSource, readPlate } from '../../core/plates/schema';
import drafting from '../ornaments/art/loop-drafting.svg?raw';
import misprint from '../ornaments/art/spot-misprint.svg?raw';
import type { PlateUI } from '../translation/StudyResult';
import { PlateHostContext, type PlateHost } from './host';
import { plateLabels } from './labels';
import './plates.css';

type Props = { ui: PlateUI; source: string; closed: boolean; n: number };

export default function Plate(props: Props) {
  const host = useContext(PlateHostContext);
  const cited = useContext(props.ui.SourceCiteContext);
  // A stream recreates the contexts on every frame. Only page order affects the drawing.
  const latest = useRef({ host, cited });
  useLayoutEffect(() => { latest.current = { host, cited }; });
  const actions = useMemo(() => ({
    open: (i: number) => latest.current.cited?.open(i),
    fix: (n, failed) => latest.current.host.onFix!(n, failed),
  } satisfies { open: (i: number) => void; fix: NonNullable<PlateHost['onFix']> }), []);
  return <Frame {...props} pages={cited?.sources.map(s => s.page).join(',') ?? ''}
    live={host.live} edited={host.edited} open={actions.open} onFix={host.onFix && actions.fix} />;
}

const Frame = memo(function Frame({ ui: { IconButton, Ornament, useI18n }, source, closed, n, pages, live, edited, open, onFix }: Props & {
  pages: string; open: (i: number) => void;
} & Pick<PlateHost, 'live' | 'edited' | 'onFix'>) {
  const { locale } = useI18n();
  const w = plateLabels[locale];
  const sources = useMemo(() => pages ? pages.split(',').map(page => ({ page: Number(page) })) : [], [pages]);
  const result = useMemo(() => closed ? readPlate(source, sources) : undefined, [closed, source, sources]);
  const [show, setShow] = useState(false);
  const [fix, setFix] = useState<'waiting' | 'failed'>();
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

  const code = () => <pre className="plate-source scroll-area" tabIndex={0} aria-label={w.sourceField}>{formatSource(source)}</pre>;
  const plate = result?.plate;
  function body() {
    if (!result || (result.problems && (live || fix === 'waiting'))) return <div className="plate-wait" role="status">
      <Ornament name="loop-drafting" svg={drafting} />{closed ? w.correcting : w.drawing}
    </div>;
    if (result.later) return <><p className="plate-note">{result.later === 'version' ? w.newer : w.laterType}</p>{code()}</>;
    if (result.problems) {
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
    const { plate: data } = result;
    const [before, after] = w.from.split('{pages}');
    const pages = new Map<number, number>();
    for (const i of data.cites) if (!pages.has(sources[i].page)) pages.set(sources[i].page, i);
    return <>
      <h4 className="plate-title">{data.title}</h4>
      <div className="plate-body" key={String(show)} data-swapped={show || undefined}>
        {show ? code() : <>
          <div data-pending="" />
          {data.caption && <p className="plate-caption">{data.caption}</p>}
        </>}
      </div>
      <div className="plate-foot">
        <span className="plate-from">{data.origin === 'paper' ? <>
          {before}{[...pages].map(([page, i]) => <button type="button" className="page-cite" key={page}
            onClick={() => open(i)}>p. {page}</button>)}{after}{data.approximate && ' · ' + w.approximate}
        </> : w.example}{edited && ' · ' + w.edited}</span>
        <span className="plate-tools" role="group" aria-label={w.tools}>
          <IconButton label={show ? w.drawingBack : w.source} aria-pressed={show} onClick={() => setShow(!show)}><Code /></IconButton>
        </span>
      </div>
    </>;
  }
  return <div ref={frame} className="plate" role={plate && 'figure'} aria-label={plate?.title} data-type={plate?.type}>{body()}</div>;
});
