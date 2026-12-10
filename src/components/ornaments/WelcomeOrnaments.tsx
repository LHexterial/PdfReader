import pageMark from './art/page-mark.svg?raw';
import ruleUnfurl from './art/rule-unfurl.svg?raw';
import sheetDraw from './art/sheet-draw.svg?raw';
import { Ornament } from './Ornament';
import './ornaments.css';

/** O1 · the endpaper lattice behind the greeting (a lazy chunk, so its tile never weighs on the entry CSS). */
export function WelcomeEndpaper() {
  return <span className="welcome-endpaper" aria-hidden="true" />;
}

export function WelcomePageMark() {
  return <Ornament svg={pageMark} name="page-mark" still />;
}

/** O2 · the lozenge rule between the composer and Recent reading; it unfurls with the first entrance only. */
export function WelcomeRule({ play }: { play: boolean }) {
  return <Ornament svg={ruleUnfurl} name="rule-unfurl" still={!play} />;
}

/** O3 · the first visit, before anything has been read: a sheet draws itself. */
export function WelcomeFirstSheet({ play }: { play: boolean }) {
  return <Ornament svg={sheetDraw} name="sheet-draw" still={!play} />;
}
