import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReadingTheme } from '../../types';
import { useMediaQuery } from '../../utils/useMediaQuery';
import emptyRecents from './art/empty-recents.svg?raw';
import pageMark from './art/page-mark.svg?raw';
import ruleUnfurl from './art/rule-unfurl.svg?raw';
import sheetDraw from './art/sheet-draw.svg?raw';
import { Ornament } from './Ornament';
import { hasSeen, markSeen } from './ornamentMemory';
import './WelcomeScene.css';
import './ornaments.css';

const WIDE_WELCOME = '(min-width: 1024px) and (min-height: 820px)';
const WelcomeScene = lazy(() => import('./WelcomeScene'));

export function selectWelcomeArt(wide: boolean, theme: ReadingTheme, seen: boolean) {
  if (wide) {
    return theme === 'dark'
      ? { name: 'hero-night', replay: true } as const
      : { name: 'desk-hero', replay: seen } as const;
  }
  return seen
    ? { name: 'empty-recents', replay: true } as const
    : { name: 'sheet-draw', replay: false } as const;
}

/** O1 · the endpaper lattice behind the greeting (a lazy chunk, so its tile never weighs on the entry CSS). */
export function WelcomeEndpaper() {
  return <span className="welcome-endpaper" aria-hidden="true" />;
}

export function WelcomePageMark() {
  return <Ornament svg={pageMark} name="page-mark" still />;
}

/** O2 · the lozenge rule between the composer and Recent reading; it unfurls with the entrance. */
export function WelcomeRule({ play, replay }: { play: boolean; replay: boolean }) {
  return <Ornament svg={ruleUnfurl} name="rule-unfurl" still={!play} data-replay={replay ? 'true' : undefined} />;
}

/** O3 · a sheet draws itself the first time the reader sees the standard empty desk. */
function WelcomeSmallScene({ name, replay }: { name: 'sheet-draw' | 'empty-recents'; replay: boolean }) {
  useEffect(() => { markSeen('first-sheet'); }, []);
  return <Ornament svg={name === 'sheet-draw' ? sheetDraw : emptyRecents} name={name} data-replay={replay ? 'true' : undefined} />;
}

function WelcomeArt({ wide, theme }: { wide: boolean; theme: ReadingTheme }) {
  // Keep the chosen frame for this visit after the mounted ornament marks it seen.
  const [seen] = useState(() => hasSeen(wide ? 'desk-hero' : 'first-sheet'));
  const art = selectWelcomeArt(wide, theme, seen);
  if (art.name === 'hero-night' || art.name === 'desk-hero') return <WelcomeScene {...art} />;
  return <WelcomeSmallScene {...art} />;
}

export function WelcomeEmptyArt({ phone, theme }: { phone: boolean; theme: ReadingTheme }) {
  const wide = useMediaQuery(WIDE_WELCOME) && !phone;
  const scene = wide ? (theme === 'dark' ? 'night' : 'desk') : 'sheet';
  return <Suspense fallback={null}><WelcomeArt key={scene} wide={wide} theme={theme} /></Suspense>;
}
