import type { ReactNode } from 'react';
import './EmptyIllustrations.css';

const paper = 'var(--illus-paper)';
const accent = 'var(--illus-accent)';
const shadow = 'var(--illus-shadow)';

function Illustration({ name, children }: { name: string; children: ReactNode }) {
  return <svg className="empty-illustration" data-illustration={name} viewBox="0 0 160 120" width={132} height={99}
    fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="80" cy="106" rx="46" ry="5" fill={shadow} stroke="none" />
    {children}
  </svg>;
}

export function EmptyState({ illustration, title, body, actions }: {
  illustration: ReactNode; title?: string; body: ReactNode; actions: ReactNode;
}) {
  return <div className="illustrated-empty">
    {illustration}
    {title && <h3>{title}</h3>}
    <p>{body}</p>
    <div className="illustrated-empty-actions">{actions}</div>
  </div>;
}

export function EmptyOutlineIllustration() {
  return <Illustration name="outline">
    <path d="M54 14h40l14 14v72a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill={paper} />
    <path d="M94 14v14h14" />
    <path d="M60 34h22" strokeWidth="2.5" />
    <path d="M62 46v40" strokeDasharray="1 4" opacity=".6" />
    <circle cx="62" cy="50" r="2.5" fill={accent} stroke={accent} />
    <path d="M70 50h24" />
    <path d="M68 62h-6M74 62h18" opacity=".7" />
    <path d="M68 74h-6M74 74h14" opacity=".7" />
    <path d="M68 86h-6M74 86h20" opacity=".7" />
    <path d="M116 40l6-6M120 48h8M116 56l6 6" stroke={accent} />
  </Illustration>;
}

export function EmptyBookmarksIllustration() {
  return <Illustration name="bookmarks">
    <path d="M50 22h52a4 4 0 0 1 4 4v74a4 4 0 0 1-4 4H50a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4z" fill={paper} />
    <path d="M56 40h30M56 50h40M56 60h34M56 70h38M56 80h26" opacity=".55" />
    <path d="M90 12v34l7-6 7 6V12z" fill={accent} stroke={accent} />
    <path d="M84 12h26" strokeWidth="1.5" />
    <path d="M122 70c6 0 10 4 10 10" strokeDasharray="1 4" opacity=".6" />
    <path d="M126 92l4 4 8-8" stroke={accent} opacity=".9" />
  </Illustration>;
}

export function EmptySearchIllustration() {
  return <Illustration name="search">
    <path d="M38 24h56a4 4 0 0 1 4 4v72a4 4 0 0 1-4 4H38a4 4 0 0 1-4-4V28a4 4 0 0 1 4-4z" fill={paper} />
    <path d="M44 40h40M44 50h44M44 60h30M44 70h42M44 80h36M44 90h24" opacity=".5" />
    <circle cx="104" cy="62" r="18" fill={paper} />
    <circle cx="104" cy="62" r="18" />
    <path d="M117 75l15 15" strokeWidth="4" />
    <path d="M97 62h14" strokeDasharray="2 3" stroke={accent} />
  </Illustration>;
}

export function EmptyNotesIllustration() {
  return <Illustration name="notes">
    <path d="M46 28l58-8 8 60-14 16-44 6z" fill={paper} />
    <path d="M98 96l-2-14 16-2" />
    <path d="M58 46l36-5M60 58l30-4M61 70l22-3" opacity=".55" />
    <circle cx="75" cy="27" r="5" fill={accent} stroke={accent} />
    <path d="M75 32v6" stroke={accent} />
    <path d="M124 30l10 10-26 26-12 2 2-12z" />
    <path d="M120 34l10 10" stroke={accent} />
  </Illustration>;
}

export function EmptyBuffersIllustration() {
  return <Illustration name="buffers">
    <path d="M30 100h100" opacity=".35" />
    <path d="M44 46h36l10 10v44H44z" fill={paper} opacity=".9" />
    <path d="M38 52h36l10 10v38H38z" fill={paper} />
    <path d="M74 52v10h10" />
    <path d="M46 72h26M46 82h20" opacity=".5" />
    <g transform="rotate(-8 112 40)">
      <path d="M96 20h24l8 8v32H96z" fill={paper} strokeDasharray="3 3" />
      <path d="M112 34v12M106 40h12" stroke={accent} />
    </g>
    <path d="M100 70c-4 6-10 10-16 12" strokeDasharray="1 4" opacity=".6" />
  </Illustration>;
}

export function EmptyGlossaryIllustration() {
  return <Illustration name="glossary">
    <path d="M40 22h72a4 4 0 0 1 4 4v72a4 4 0 0 1-4 4H40a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4z" fill={paper} />
    <path d="M46 34h22" strokeWidth="2.5" opacity=".8" />
    <path d="M46 48h12" strokeWidth="2.5" />
    <path d="M66 48h40" opacity=".5" />
    <path d="M46 62h16" strokeWidth="2.5" />
    <path d="M66 62h32" opacity=".5" />
    <path d="M46 76h10" strokeWidth="2.5" />
    <path d="M66 76h40" opacity=".5" />
    <path d="M46 90h14" strokeWidth="2.5" />
    <path d="M66 90h28" opacity=".5" />
    <path d="M116 40h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5" fill={accent} stroke={accent} />
  </Illustration>;
}

export function EmptyCollectionIllustration() {
  return <Illustration name="collection">
    <path d="M22 90h116M26 96h108" />
    <path d="M34 96v8M126 96v8" opacity=".6" />
    <path d="M32 90V50a2 2 0 0 1 2-2h4v38h12v4z" fill={paper} />
    <path d="M128 90V50a2 2 0 0 0-2-2h-4v38h-12v4z" fill={paper} />
    <path d="M71 90V56h18v34" strokeDasharray="2 4" opacity=".55" />
    <path d="M72 96h16v6a2 2 0 0 1-2 2H74a2 2 0 0 1-2-2z" fill={accent} stroke={accent} />
  </Illustration>;
}
