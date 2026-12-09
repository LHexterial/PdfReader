import type { ReadingTheme } from '../../types';

/*
 * State-morph icons (Phase 16 §2.6.2) on the lucide 24 grid, stroke 1.75. Each state is drawn once and the change is a
 * CSS transition over --dur-2 (see .morph-icon in app.css); reduced motion switches instantly.
 */
const svg = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Bookmark: outline → filled, with a short drop when it turns on. */
export function BookmarkMorph({ on }: { on: boolean }) {
  return <svg {...svg} className="morph-icon morph-bookmark" data-on={on || undefined} aria-hidden="true">
    <path className="morph-bookmark-fill" d="M17 3a2 2 0 0 1 2 2v15.5l-7-4-7 4V5a2 2 0 0 1 2-2Z" />
  </svg>;
}

/** Panel toggle: the panel bar slides in and out of the frame. */
export function SidebarToggleMorph({ open, side = 'left' }: { open: boolean; side?: 'left' | 'right' }) {
  return <svg {...svg} className="morph-icon morph-panel" data-open={open || undefined} data-side={side} aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path className="morph-panel-bar" d={side === 'left' ? 'M9 4v16' : 'M15 4v16'} />
    <rect className="morph-panel-fill" x={side === 'left' ? 3 : 15} y="4" width="6" height="16" rx="2" stroke="none" />
  </svg>;
}

/** Theme: sun, page and moon share one slot and cross-fade with a small turn. */
export function ThemeMorph({ theme }: { theme: ReadingTheme }) {
  return <svg {...svg} className="morph-icon morph-theme" data-theme-icon={theme} aria-hidden="true">
    <g className="morph-theme-light">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </g>
    <g className="morph-theme-sepia">
      <path d="M6 3.5h9l3.5 3.5v13.5H6Z" />
      <path d="M9 10h6M9 13.5h6M9 17h4" />
    </g>
    <g className="morph-theme-dark">
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
    </g>
  </svg>;
}

/** Play ↔ pause for auto-scroll: the two bars and the triangle trade places. */
export function PlayPauseMorph({ playing }: { playing: boolean }) {
  return <svg {...svg} className="morph-icon morph-play" data-playing={playing || undefined} aria-hidden="true">
    <path className="morph-play-triangle" d="M7 4.5v15l12-7.5Z" />
    <path className="morph-play-bars" d="M8 5v14M16 5v14" />
  </svg>;
}
