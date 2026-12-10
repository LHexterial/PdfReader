/** A wait as one short unit, the way a reader thinks of it: 1 min, 10 min, 3 d, 2 mo. */
export function formatWait(ms: number, locale: string) {
  const minutes = ms / 60_000;
  const [value, unit] = minutes < 60 ? [Math.max(1, Math.round(minutes)), 'minute']
    : minutes < 60 * 24 ? [Math.round(minutes / 60), 'hour']
      : minutes < 60 * 24 * 30 ? [Math.round(minutes / 1440), 'day']
        : minutes < 60 * 24 * 365 ? [Math.round(minutes / 43_200), 'month']
          : [Math.round(minutes / 525_600 * 10) / 10, 'year'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' }).format(value);
}
