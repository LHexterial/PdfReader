import { useId, useMemo } from 'react';
import type { HTMLAttributes } from 'react';

/**
 * Gives a drawing's ids (gradients, clip paths) a per-instance suffix, so two copies of one drawing never share an id
 * and a hidden copy can never break a visible one's url(#…) references.
 */
export function scopeSvgIds(svg: string, scope: string) {
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id);
  return ids.reduce((text, id) => text
    .replaceAll(`id="${id}"`, `id="${id}-${scope}"`)
    .replaceAll(`url(#${id})`, `url(#${id}-${scope})`)
    .replaceAll(`href="#${id}"`, `href="#${id}-${scope}"`), svg);
}

/**
 * Phase 18 · one ornament or spot drawing from `./art/` (style guide §9.7), imported with `?raw` by the caller so each
 * chunk carries only the drawings it shows. Purely decorative: hidden from assistive technology.
 *
 * Drawings from the animated set draw themselves when they mount (motion.css `.m-*`); `still` shows the finished art
 * instead, for every visit after the first. To replay, remount with a new `key`.
 */
export function Ornament({ svg, name, className, still, ...rest }: {
  svg: string;
  /** Names the drawing for styles and tests (`data-ornament`). */
  name: string;
  still?: boolean;
  /** Extra attributes for placement, such as `data-c` for a corner. */
  [attribute: `data-${string}`]: string | undefined;
} & Omit<HTMLAttributes<HTMLSpanElement>, 'children' | 'dangerouslySetInnerHTML'>) {
  const scope = useId().replace(/[^\w-]/g, '');
  const html = useMemo(() => scopeSvgIds(svg, scope), [svg, scope]);
  return <span {...rest} className={className ? `ornament ${className}` : 'ornament'} data-ornament={name}
    data-still={still || undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
