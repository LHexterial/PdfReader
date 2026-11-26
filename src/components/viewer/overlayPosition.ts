import type { NormalizedRect } from '../../types';

export function rectStyle({ x, y, width, height }: NormalizedRect) {
  return { left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` };
}
