import type { WarmthPreferences } from '../../types';

const MINUTES_PER_DAY = 24 * 60;
/** Each ramp runs from an hour before to an hour after its configured time. */
export const WARMTH_RAMP_MINUTES = 120;
export const WARMTH_TICK_MS = 60_000;

function wrap(minutes: number) {
  return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

/**
 * Paper warmth (0–1) at a local time. `evening` ramps in linearly across startMinutes ± 60 min and out across
 * endMinutes ± 60 min, wrapping past midnight. No geolocation: the reader sets the hours.
 */
export function warmthAt(date: Date, settings: WarmthPreferences): number {
  const strength = clamp01(settings.strength);
  if (settings.schedule === 'off' || strength === 0) return 0;
  if (settings.schedule === 'always') return strength;
  const night = wrap(settings.endMinutes - settings.startMinutes);
  if (night === 0) return 0;
  const now = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const position = wrap(now - (settings.startMinutes - WARMTH_RAMP_MINUTES / 2));
  // One night's envelope at `p` minutes after its rise began.
  const envelope = (p: number) => p >= night + WARMTH_RAMP_MINUTES ? 0
    : Math.min(clamp01(p / WARMTH_RAMP_MINUTES), clamp01(1 - (p - night) / WARMTH_RAMP_MINUTES));
  // With less than two hours off, last night's fall overlaps tonight's rise; the brighter of the two keeps it continuous.
  return strength * Math.max(envelope(position), envelope(position + MINUTES_PER_DAY));
}
