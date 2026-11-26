const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${number.format(size / 1024)} KB`;
  return `${number.format(size / (1024 * 1024))} MB`;
}
