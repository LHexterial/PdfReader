import { lazy, Suspense, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { layout, nearestStop, readingText, stopAt, table, type Scene } from '../../core/plates/geometry';
import { guessScene, type Grip, type Guess } from '../../core/plates/guess';
import type { PlateData, Positions } from '../../core/plates/schema';
import { Study } from './Study';
import { Drawing, Key } from './Drawing';
import type { plateLabels } from './labels';

const Flow = lazy(() => import('./Flow'));

type Words = (typeof plateLabels)[keyof typeof plateLabels];

function bold(text: string) {
  const b = document.createElement('b');
  b.textContent = text;
  return b;
}

/** Pointer movements update only the reading and its guides, never the plot. */
function Probe({ scene, grips, onGuess, id, words, refresh }: {
  scene: Scene; grips?: Grip[]; onGuess?: (points: Guess['points']) => void; id: string; words: Words; refresh: RefObject<() => void>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLInputElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const shown = useRef<number | undefined>(undefined);
  const last = scene.stops.length - 1;
  const middle = Math.round(last / 2);
  const read = (k?: number) => {
    const node = stage.current!;
    const plate = node.closest('.plate');
    shown.current = k;
    node.toggleAttribute('data-reading', k !== undefined);
    plate?.toggleAttribute('data-reading', k !== undefined);
    if (k === undefined) { line.current!.replaceChildren(); return; }
    const s = stopAt(scene, k), { box } = scene;
    const guide = node.querySelector('.plate-guide')!;
    const band = node.querySelector<SVGRectElement>('.plate-guide-band')!;
    if (s.band || s.row) {
      const [x, y, width, height] = s.band
        ? [s.band[0], box.t, s.band[1] - s.band[0], box.b - box.t]
        : [0, s.row![0] - 2, scene.width, s.row![1] - s.row![0]];
      for (const [name, value] of Object.entries({ x, y, width, height })) band.setAttribute(name, String(value));
      band.style.display = '';
      guide.setAttribute('d', '');
    } else {
      band.style.display = 'none';
      guide.setAttribute('d', `M${s.x} ${box.t}V${box.b}`);
    }
    node.querySelectorAll('.plate-at').forEach((circle, i) => {
      const y = s.values.find(v => v.i === i)?.y;
      circle.toggleAttribute('data-shown', y !== undefined);
      if (y !== undefined) {
        circle.setAttribute('cx', String(s.x));
        circle.setAttribute('cy', String(y));
      }
    });
    line.current!.replaceChildren(s.axis ? s.axis + ' ' : '', bold(s.label), ': ',
      ...s.values.flatMap((v, i) => [(i ? ' · ' : '') + v.label + ' ', bold(v.text)]));
    probe.current!.value = String(k);
    probe.current!.setAttribute('aria-valuetext', readingText(s));
  };
  /** Where the pointer is in the drawing. */
  const place = (event: PointerEvent) => {
    const rect = stage.current!.querySelector('svg')!.getBoundingClientRect(), scale = scene.width / rect.width;
    return rect.width ? [(event.clientX - rect.left) * scale, (event.clientY - rect.top) * scale] : undefined;
  };
  const point = (event: PointerEvent) => {
    const at = place(event);
    if (!at) return;
    const k = nearestStop(scene, at[0], at[1]);
    if (shown.current !== k) read(k);
  };
  /** From the pointer to the point it took hold of, so the point doesn't jump to it. */
  const hold = useRef<number | undefined>(undefined);
  const { t, b } = scene.box;
  const move = (k: number, y: number) =>
    onGuess!(grips!.map(p => [p.k, p.k === k ? scene.V!(Math.min(b, Math.max(t, y))) : p.v]));
  const letGo = () => { hold.current = undefined; };
  useLayoutEffect(() => {
    const plate = stage.current!.closest('.plate');
    refresh.current = () => { if (shown.current !== undefined) read(Math.min(shown.current, last)); };
    refresh.current();
    return () => plate?.removeAttribute('data-reading');
  }, [scene]);
  return <>
    <div className="plate-stage" ref={stage} onPointerMove={point} onPointerDown={point}
      onPointerLeave={e => { if (e.pointerType === 'mouse' && !e.currentTarget.contains(document.activeElement)) read(); }}
      onKeyDown={e => {
        if (e.key === 'Escape' && shown.current !== undefined) { e.stopPropagation(); read(); }
      }}>
      <Drawing scene={scene} id={id} />
      <input ref={probe} className="plate-probe" type="range" min={0} max={last} defaultValue={middle}
        step={scene.curve ? 4 : 1} aria-label={words.read} aria-valuetext={readingText(stopAt(scene, middle))}
        onInput={e => read(+e.currentTarget.value)} onFocus={e => read(+e.currentTarget.value)} onBlur={() => read()} />
      {grips?.map(({ k, x, y }) => {
        const { axis, label, values } = stopAt(scene, k), mine = values.at(-1)!;
        return <span key={k} className="plate-grip" style={{ left: x / scene.width * 100 + '%', top: y / scene.height * 100 + '%' }}
          onPointerDown={e => {
            const at = !e.button && place(e);
            if (!at) return;
            // The press would otherwise take the focus away again, or start a selection.
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            hold.current = at[1] - y;
            e.currentTarget.querySelector('input')!.focus({ preventScroll: true });
            read(k);
          }} onPointerMove={e => {
            const at = hold.current !== undefined && place(e);
            if (!at) return;
            e.stopPropagation();
            move(k, at[1] - hold.current!);
          }} onPointerUp={letGo} onPointerCancel={letGo}>
          <input type="range" min={0} max={100} step={2} value={Math.round((b - y) / (b - t) * 100)}
            aria-label={mine.label + ' · ' + axis + ' ' + label} aria-valuetext={mine.text} aria-describedby={id + 'g'}
            onChange={e => move(k, b - e.currentTarget.valueAsNumber / 100 * (b - t))} onFocus={() => read(k)} onBlur={() => read()} />
        </span>;
      })}
    </div>
    <p className="plate-reading" ref={line} aria-hidden="true" style={{ '--lines': scene.readingLines } as CSSProperties} />
  </>;
}

function Values({ plate, scene, words }: { plate: PlateData; scene: Scene; words: Words }) {
  const { rows, shown, total } = table(scene);
  return <div className="visually-hidden plate-values"><table>
    <caption>{words.values.replace('{title}', () => plate.title)}
      {shown < total && '. ' + words.some.replace('{shown}', String(shown)).replace('{total}', String(total))}</caption>
    <thead><tr><th scope="col">{plate.x.label ?? 'x'}</th>
      {scene.marks.filter(m => !m.hidden).map(m => <th key={m.id} scope="col">{m.label}</th>)}</tr></thead>
    <tbody>{rows.map(({ label, cells }, i) => <tr key={i}><th scope="row">{label}</th>
      {cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

export function Reading({ plate, words, positions, controls, sources, open, guess, onGuess, expanded = false }: {
  plate: PlateData; words: Words; positions?: Positions;
  sources?: readonly { page: number }[]; open?: (i: number) => void;
  controls?: (scene: Scene, refresh: () => void) => ReactNode;
  guess?: Guess; onGuess?: (guess: Guess) => void;
  expanded?: boolean;
}) {
  const refresh = useRef(() => {});
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = body.current!;
    const measure = () => setWidth(Math.round(node.clientWidth));
    // Reading clientWidth would force layout inside a skipped sheet row.
    // ResizeObserver delivers its first size when the row enters the rendering area.
    if (typeof ResizeObserver === 'undefined') return measure();
    if (node.checkVisibility?.({ contentVisibilityAuto: true }) !== false) measure();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  const scene = useMemo(() => {
    if (!width || (plate.type !== 'function' && plate.type !== 'chart')) return;
    if (plate.type !== 'function' || !positions) return layout(plate, width, words);
    // Resizing during a drag must use the current positions, including for the probe and table.
    const params = plate.params.map(p => ({ ...p, at: positions[p.id] }));
    return { ...layout({ ...plate, params }, width, words), positions };
  }, [width, plate, words, positions]);
  const drawn: Scene & { grips?: Grip[] } | undefined = useMemo(() => scene && guess ? guessScene(scene, guess, label => words.guessOf.replace('{name}', () => label)) : scene,
    [scene, guess, words]);
  // The answer is plotted over the guess once, when it is asked for and not when the drawing comes back.
  const shown = guess?.shown, before = useRef(shown);
  useLayoutEffect(() => {
    const asked = shown && before.current === false, node = body.current!;
    before.current = shown;
    node.toggleAttribute('data-revealed', asked);
  }, [shown]);
  const flowWidth = width || (expanded ? 520 : 0);
  return <div className="plate-body" ref={body}>
    {(plate.type === 'timeline' || plate.type === 'compare') && <>
      <Study plate={plate} missing={words.missing} sources={sources} open={open} />
      {plate.caption && <p className="plate-caption">{plate.caption}</p>}
    </>}
    {plate.type === 'svg' && <>
      <div className="plate-illustration scroll-area" role="img" aria-label={plate.title}
        aria-describedby={plate.caption ? id + '-caption' : undefined} tabIndex={0}>
        <div style={{
          minWidth: Math.min(4096, plate.width * 12 / 14),
          maxWidth: Math.min(4096, Math.max(1, Math.round(plate.width * (expanded ? 2 : 16 / 14)))),
          marginInline: 'auto',
        }}>{plate.drawing}</div>
      </div>
      {plate.caption && <p id={id + '-caption'} className="plate-caption">{plate.caption}</p>}
    </>}
    {flowWidth > 0 && (plate.type === 'flow' || plate.type === 'concept') && <>
      <Suspense fallback={<p role="status">{words.drawing}</p>}>
        <Flow plate={plate} width={flowWidth} expanded={expanded} words={words} sources={sources} open={open} />
      </Suspense>
      {plate.caption && <p className="plate-caption">{plate.caption}</p>}
    </>}
    {scene && drawn && <>
      <Key scene={drawn} id={id} />
      <Probe refresh={refresh} scene={drawn} grips={drawn.grips} onGuess={points => onGuess!({ shown: false, points })} id={id} words={words} />
      {guess && <div className="plate-guess">
        <div><p id={id + 'g'} role="status">{shown ? words.guessShown : words.guessBody}</p>
          <p aria-hidden="true">{shown ? words.guessBody : words.guessShown}</p></div>
        <button type="button" className="button secondary" onClick={() => onGuess!({ ...guess, shown: !shown })}>
          {shown ? words.guessAgain : words.reveal}</button>
      </div>}
      {plate.caption && <p className="plate-caption">{plate.caption}</p>}
      {controls?.(scene, () => refresh.current())}
      <Values plate={plate} scene={drawn} words={words} />
    </>}
  </div>;
}
