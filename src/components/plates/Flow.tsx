import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { editLink } from '../../core/plates/editLink';
import { flowLayout, nextFlowNode, type FlowScene } from '../../core/plates/flow';
import { SourceCiteContext } from '../translation/sourceCite';
import type { ConceptPlate, GraphPlate } from '../../core/plates/schema';
import { prefersReducedMotion } from '../../utils/motion';
import { flowRevisions, LinkEditContext, useLinked } from './host';
import { plateLabels } from './labels';
import './flow.css';

type Words = (typeof plateLabels)[keyof typeof plateLabels];
const stagger = (i: number) => ({ '--n': Math.min(i, 8) }) as CSSProperties;

function ConceptDetails({ plate, node, words, open, id }: {
  plate: ConceptPlate; node: ConceptPlate['nodes'][number]; words: Words; open: (i: number) => void; id: string;
}) {
  const cited = useContext(SourceCiteContext);
  const edit = useContext(LinkEditContext);
  const [problem, report] = useState<'selectPassage' | 'linkLimit'>();
  function change(index: number, cite: boolean) {
    // Keep keyboard undo in the owning pane when the action button disappears.
    document.getElementById(id)?.focus({ preventScroll: true });
    if (!edit) return;
    const passage = cite ? edit.editor.passage() : null;
    if (passage === undefined) return report('selectPassage');
    const result = editLink(edit.editor.block, edit.n, index, passage);
    if (typeof result === 'string') return report(result);
    report(undefined);
    edit.editor.apply(result.text, result.anchors);
  }
  const names = new Map(plate.nodes.map(n => [n.id, n.label]));
  const links = plate.edges.filter(e => e.from === node.id || e.to === node.id);
  const refs = [...new Set([...node.cites, ...links.flatMap(e => e.cites)])];
  const pages = (ids: number[]) => ids.map(i => <button key={i} type="button" className="page-cite"
    onClick={() => open(i)}>p. {cited?.sources[i]?.page}</button>);
  return <section className="plate-concept" tabIndex={-1} id={id} aria-label={node.label} aria-live="polite">
    <strong>{node.label}</strong>{pages(node.cites)}
    {links.length > 0 && <ul>{links.map(e => {
      const index = plate.edges.indexOf(e);
      return <li key={index}>
        <span id={id + '-' + index}>{names.get(e.from)} {e.label} → {names.get(e.to)} {e.dashed ? words.inferred : pages(e.cites)}</span>
        {edit && <div>
          {e.dashed && <button type="button" className="button chat-quiet" aria-describedby={id + '-' + index}
            onClick={() => change(index, true)}>{words.citeSelection}</button>}
          <button type="button" className="button chat-quiet" aria-describedby={id + '-' + index}
            onClick={() => change(index, false)}>{words.removeLink}</button>
        </div>}
      </li>;
    })}</ul>}
    {problem && <p role="alert">{words[problem]}</p>}
    {refs.map(i => {
      const source = cited?.sources[i];
      const quote = source?.quote || source?.text;
      return quote && <blockquote key={i} dir="auto" className="plate-quote scroll-area">{quote} {pages([i])}</blockquote>;
    })}
  </section>;
}

export default function Flow({ plate, width, words = plateLabels.en, sources, open, expanded = false }: {
  plate: GraphPlate; width: number; expanded?: boolean; words?: Words; sources?: readonly { page: number }[]; open?: (i: number) => void;
}) {
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const right = plate.direction === 'right' && width >= 520;
  const scene = useMemo(() => flowLayout(plate, right ? 520 : 0), [plate, right]);
  // Use spare room for legibility, but don't shrink wide diagrams to fit.
  const zoom = expanded ? Math.max(1, Math.min(1.5, width / scene.width)) : 1;
  const [activeId, setActiveId] = useState<string>(() => scene.order[0] ?? '');
  const [selected, select] = useState<string>();
  const concept = plate.type === 'concept';
  const linked = useLinked();
  const detail = concept && open && plate.nodes.find(n => n.id === selected);
  const active = scene.nodes.some(n => n.id === activeId) ? activeId : (scene.order[0] ?? '');

  const { orderedNodes, itemIds, outlineText } = useMemo(() => {
    const byId = new Map(scene.nodes.map(n => [n.id, n]));
    const ordered = scene.order.map(id => byId.get(id)!);
    const ids = new Map(scene.nodes.map((n, i) => [n.id, `${baseId}-n-${i}`]));
    const labels = new Map(plate.nodes.map(n => [n.id, n.label]));
    const texts = new Map<string, string>();
    for (const node of ordered) {
      const meta: string[] = [];
      if (node.kind === 'decision') meta.push(words.decision);
      else if (node.kind === 'end') meta.push(words.end);
      const page = sources?.[node.cites[0]]?.page;
      if (page) meta.push('p. ' + page);
      const arrows = plate.edges.filter(e => e.from === node.id).map(e => {
        const target = labels.get(e.to) ?? e.to;
        if (plate.type === 'concept') {
          const evidence = e.dashed ? words.inferred : e.cites.map(i => 'p. ' + sources?.[i]?.page).join(', ');
          return `${e.label ?? ''} → ${target} (${evidence})`;
        }
        if (e.label && e.dashed) return `${e.label} (${words.dashed}): ${target}`;
        if (e.label) return `${e.label}: ${target}`;
        if (e.dashed) return `(${words.dashed}) ${target}`;
        return target;
      });
      texts.set(node.id, `${node.label}${meta.length ? ` (${meta.join(', ')})` : ''}${arrows.length ? ` → ${arrows.join('; ')}` : ''}`);
    }
    return { orderedNodes: ordered, itemIds: ids, outlineText: texts };
  }, [scene, plate, sources, words, baseId]);

  const history = useRef<{ prev?: FlowScene['nodes']; curr?: { plate: GraphPlate; nodes: FlowScene['nodes'] }; done?: GraphPlate }>({});
  useLayoutEffect(() => {
    // The dialog is nested inside the original plate. Only the inline SVG owns revisions.
    if (expanded) return;
    const svg = svgRef.current;
    const host = svg?.closest<HTMLElement>('.plate');
    if (!svg || !host) return;
    if (history.current.curr && history.current.curr.plate !== plate) {
      history.current.prev = history.current.curr.nodes;
    }
    history.current.curr = { plate, nodes: scene.nodes };
    let stop: (() => void) | undefined;
    const play = () => {
      const oldNodes = history.current.prev;
      const now = history.current.curr;
      if (!oldNodes || !now || history.current.done === now.plate || !host.hasAttribute('data-revised') || prefersReducedMotion()) return;
      history.current.done = now.plate;
      stop?.();
      const oldById = new Map(oldNodes.map(n => [n.id, n]));
      const nowById = new Map(now.nodes.map(n => [n.id, n]));
      const touched: SVGGElement[] = [];
      for (const el of svg.querySelectorAll<SVGGElement>('.plate-node[data-part]')) {
        const id = el.dataset.part!;
        const target = nowById.get(id);
        if (!target) continue;
        const before = oldById.get(id);
        if (before) {
          const dx = Math.round((before.x - target.x) * 10) / 10;
          const dy = Math.round((before.y - target.y) * 10) / 10;
          if (Math.hypot(dx, dy) > 0.5) {
            el.style.setProperty('--dx', dx + 'px');
            el.style.setProperty('--dy', dy + 'px');
            el.dataset.moved = '';
            touched.push(el);
          }
        } else {
          el.dataset.added = '';
          touched.push(el);
        }
      }
      const ghosts: SVGGElement[] = [];
      for (const before of oldNodes) {
        if (nowById.has(before.id)) continue;
        const g = document.createElementNS(svg.namespaceURI, 'g') as SVGGElement;
        g.setAttribute('class', 'plate-node plate-node-out');
        g.setAttribute('aria-hidden', 'true');
        g.setAttribute('transform', `translate(${before.x} ${before.y})`);
        if (before.main) g.dataset.main = '';
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', before.path);
        g.append(path);
        before.lines.forEach((line, j) => {
          const text = document.createElementNS(svg.namespaceURI, 'text');
          text.setAttribute('y', String(4.5 + (j - (before.lines.length - 1) / 2) * 18));
          text.textContent = line;
          g.append(text);
        });
        svg.append(g);
        ghosts.push(g);
      }
      const clear = () => {
        for (const el of touched) {
          delete el.dataset.moved;
          delete el.dataset.added;
          el.style.removeProperty('--dx');
          el.style.removeProperty('--dy');
        }
        for (const g of ghosts) g.remove();
        delete host.dataset.revised;
      };
      const timer = setTimeout(clear, 900);
      const ended = () => {
        if (!svg.getAnimations?.({ subtree: true }).some(a => a.playState === 'running')) clear();
      };
      svg.addEventListener('animationend', ended);
      stop = () => { clearTimeout(timer); svg.removeEventListener('animationend', ended); clear(); };
      return stop;
    };
    flowRevisions.set(host, play);
    if (host.hasAttribute('data-revised')) play();
    return () => {
      stop?.();
      if (flowRevisions.get(host) === play) flowRevisions.delete(host);
    };
  }, [plate, scene, expanded]);

  function focusNode(id: string) {
    setActiveId(id);
    const target = Array.from(svgRef.current?.querySelectorAll<SVGGElement>('.plate-node') ?? [])
      .find(el => el.dataset.part === id);
    target?.focus();
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  return <>
    <div className="plate-flow scroll-area">
      <svg ref={svgRef} viewBox={`0 0 ${scene.width} ${scene.height}`} width={scene.width * zoom} height={scene.height * zoom}
        role="group" aria-label={plate.title} textAnchor="middle">
        {scene.edges.map((edge, i) => {
          const jump = concept && !edge.dashed && open ? () => open(edge.cites[0]) : undefined;
          return <g aria-hidden="true" className="plate-flow-edge" key={i} style={stagger(edge.step)}
            onClick={jump} data-linked={jump ? '' : undefined}>
            {jump && <path className="plate-link-hit" d={edge.path} />}
            <path className="plate-edge" data-dashed={edge.dashed || undefined} d={edge.path} />
            <path className="plate-arrow" transform={`translate(${edge.tip.x} ${edge.tip.y}) rotate(${edge.angle * 180 / Math.PI})`} d="M0 0L-8 -4V4Z" />
            {edge.lines.map((s, j) => <text key={j} className="plate-edge-label" x={edge.x} y={edge.y + 4 + (j - (edge.lines.length - 1) / 2) * 18}>{s}</text>)}
          </g>;
        })}
        {scene.nodes.map(node => {
          const index = node.cites[0], page = sources?.[index]?.page;
          const jump = concept && open ? () => select(current => current === node.id ? undefined : node.id)
            : page && open ? () => open(index) : undefined;
          // The enlarged copy lies over the text, so there are no words to go to from it.
          const words = !expanded && linked(node.id);
          return <g className="plate-node" key={node.id} data-part={node.id} style={stagger(node.step)}
            transform={`translate(${node.x} ${node.y})`} data-main={node.main || undefined}
            data-linked={words ? jump ? 'own' : '' : undefined} role={jump || words ? 'button' : 'group'} tabIndex={node.id === active ? 0 : -1}
            aria-label={jump && page && !concept ? node.label + ', p. ' + page : node.label}
            aria-expanded={concept && open ? selected === node.id : undefined}
            aria-controls={detail && detail.id === node.id ? baseId + '-details' : undefined}
            aria-describedby={itemIds.get(node.id)}
            onFocus={() => setActiveId(node.id)}
            onClick={() => { setActiveId(node.id); jump?.(); }}
            onKeyDown={e => {
              if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
              if (detail && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); select(undefined); return; }
              if ((jump || words) && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                return;
              }
              const next = nextFlowNode(scene, plate, node.id, e.key);
              if (next) {
                e.preventDefault();
                e.stopPropagation();
                if (next !== node.id) focusNode(next);
              }
            }}>
            <g className="plate-node-body">
              <path d={node.path} />
              {node.lines.map((s, j) => <text key={j} y={4.5 + (j - (node.lines.length - 1) / 2) * 18}>{s}</text>)}
            </g>
          </g>;
        })}
      </svg>
    </div>
    {concept && plate.edges.length > 0 && <p className="plate-caption">{words.legend}</p>}
    {detail && open && <ConceptDetails key={detail.id} plate={plate} node={detail} words={words} open={open} id={baseId + '-details'} />}
    <div className="visually-hidden plate-outline">
      <p id={baseId + '-outline'}>{words.outline.replace('{title}', () => plate.title)}</p>
      <ol aria-labelledby={baseId + '-outline'}>
        {orderedNodes.map(node => <li key={node.id} id={itemIds.get(node.id)}>{outlineText.get(node.id)}</li>)}
      </ol>
    </div>
  </>;
}
