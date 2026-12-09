import type { CSSProperties } from 'react';
import cropMarks from './art/crop-marks.svg?raw';
import dropTarget from './art/drop-target.svg?raw';
import { Ornament } from './Ornament';
import './ornaments.css';

const CORNERS = [['tl', -1, -1], ['tr', 1, -1], ['bl', -1, 1], ['br', 1, 1]] as const;

/**
 * O4 · a file dragged over the window: a hatched field, printer's crop marks closing in from outside, and (on the
 * reading desk) a sheet lowered into the frame. Mounted per drag-enter, so it plays once each time.
 */
export default function DropZoneArt({ art }: { art?: boolean }) {
  return <>
    <span className="drop-hatch" aria-hidden="true" />
    {CORNERS.map(([corner, dx, dy]) => <Ornament key={corner} svg={cropMarks} name="crop-marks" className="drop-crop m-converge"
      style={{ '--dx': dx, '--dy': dy } as CSSProperties} data-c={corner} />)}
    {art && <Ornament svg={dropTarget} name="drop-target" className="drop-art" />}
  </>;
}
