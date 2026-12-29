import type { ComparePlate, TimelinePlate } from '../../core/plates/schema';

import { useLinked } from './host';

export function Study({ plate, missing, sources, open }: {
  plate: ComparePlate | TimelinePlate; missing: string;
  sources?: readonly { page: number }[]; open?: (i: number) => void;
}) {
  const linked = useLinked();
  const refs = (ids: number[]) => ids.map(i => {
    if (!sources?.[i]) return null;
    const label = 'p. ' + sources[i].page;
    return open ? <button type="button" key={i} className="page-cite" onClick={() => open(i)}>{label}</button>
      : <span key={i}> {label}</span>;
  });
  if (plate.type === 'timeline') return <ol className="plate-time" aria-label={plate.title}>
    {plate.events.map((event, i) => <li key={i} data-part={'t' + i} data-linked={linked('t' + i) ? '' : undefined} data-main={event.main || undefined}>
      <span>{event.when}</span><span>{linked('t' + i) ? <button type="button" className="plate-word">{event.label}</button> : event.label}{refs(event.cites)}</span>
    </li>)}
  </ol>;
  return <div className="plate-scroll scroll-area" tabIndex={0} role="region" aria-label={plate.title}>
    <table className="plate-table" aria-label={plate.title}>
      <thead><tr><td />{plate.columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
      <tbody>{plate.rows.map((row, i) => <tr key={i}>
        <th scope="row">{row.label}{refs(row.cites)}</th>
        {row.cells.map((cell, j) => <td key={j} data-missing={cell.text === null || undefined}>
          {cell.text ?? missing}{refs(cell.cites)}
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
