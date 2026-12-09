import { useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../utils/motion';
import { DURATION } from '../../utils/motionTokens';

interface Roll {
  value: string;
  previous: string;
  direction: 'up' | 'down';
  sequence: number;
}

/** Only current digits are text nodes. Departing digits are drawn by CSS from data-prev. */
export function RollingDigits({ value, enabled = true, overlay = false }: {
  value: string;
  enabled?: boolean;
  overlay?: boolean;
}) {
  const reduced = useReducedMotion();
  const previous = useRef(value);
  const sequence = useRef(0);
  const [roll, setRoll] = useState<Roll>();
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    const delta = parseFloat(value.replaceAll(',', '')) - parseFloat(before.replaceAll(',', ''));
    if (!enabled || reduced || !delta) {
      setRoll(undefined);
      return;
    }
    setRoll({ value, previous: before, direction: delta > 0 ? 'up' : 'down', sequence: ++sequence.current });
    const timer = setTimeout(() => setRoll(undefined), DURATION[2]);
    return () => clearTimeout(timer);
  }, [value, enabled, reduced]);

  const active = enabled && !reduced && roll?.value === value ? roll : undefined;
  if (!active) return overlay ? null : <>{value}</>;
  const offset = active.previous.length - value.length;
  const digit = (character: string, index: number, outgoing?: string) => {
    const changed = character !== outgoing && /\d/.test(character || outgoing || '');
    return changed ? <span className="rolling-column" key={`${active.sequence}:${index}`}
      data-prev={outgoing?.match(/\d/) ? outgoing : undefined}>
      <span>{character}</span>
      {outgoing?.match(/\d/) && <i className="rolling-ghost" data-prev={outgoing} aria-hidden="true" />}
    </span> : <span key={index}>{character}</span>;
  };
  return <span className={overlay ? 'rolling-digits page-digit-overlay' : 'rolling-digits'}
    aria-hidden={overlay || undefined} data-direction={active.direction}>
    {offset > 0 && <span className="rolling-leading" aria-hidden="true">
      {Array.from(active.previous.slice(0, offset), (character, index) => digit('', index, character))}
    </span>}
    {Array.from(value, (character, index) => digit(character, index, active.previous[index + offset]))}
  </span>;
}
