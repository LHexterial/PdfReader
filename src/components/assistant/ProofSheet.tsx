import type { ReactNode } from 'react';
import corner from '../ornaments/art/proof-corner.svg?raw';
import tick from '../ornaments/art/proof-tick.svg?raw';
import { Ornament } from '../ornaments/Ornament';

const corners = ['tl', 'tr', 'bl', 'br'];

/** A suggestion waiting for the reader: a printer's proof, trimmed at the crop marks. Nothing on it is final. */
export function ProofSheet({ title, count, color, className = '', children }: {
  title: string; count?: string; color?: string; className?: string; children: ReactNode;
}) {
  return <section className={`chat-proposal ${className}`} data-color={color} aria-label={title}>
    {corners.map(c => <Ornament key={c} svg={corner} name="proof-corner" className="proof-crop" data-c={c} still />)}
    <header className="proof-head"><h4>{title}</h4>{count && <span className="proof-count">{count}</span>}</header>
    {children}
  </section>;
}

/** What became of a suggestion. `done` draws the tick once, when the reader has just applied it. */
export function Outcome({ text, done, fresh, children }: {
  text: string; done?: boolean; fresh?: boolean; children?: ReactNode;
}) {
  return <div className="chat-outcome" data-done={done || undefined}>
    {done && <Ornament svg={tick} name="proof-tick" still={!fresh} />}
    <span role="status">{text}</span>
    {children}
  </div>;
}
