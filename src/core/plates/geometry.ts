import type { Positions } from './schema';

type Pair = [number, number];
type Anchor = 'start' | 'middle' | 'end';
export interface Stop {
  x: number; axis?: string; label: string; band?: Pair; row?: Pair;
  values: { i: number; label: string; text: string; y?: number; missing?: boolean }[];
}
export interface Mark {
  id: string; label: string; main: boolean; i: number; kind: 'line' | 'area' | 'bars' | 'points';
  d?: string; fill?: string; dots?: Pair[];
  rects?: { x: number; y: number; width: number; height: number; main: boolean }[];
}
export interface Scene {
  width: number; height: number; box: { l: number; r: number; t: number; b: number };
  base: number; grid: number[]; axis: string; across: boolean; labels: { x?: string; y?: string };
  xTicks: { x: number; y?: number; text: string; lines?: string[]; anchor: Anchor }[];
  yTicks: { y: number; text: string }[];
  notes: { x: number; y: number; text: string; anchor: Anchor; quiet?: boolean }[];
  marks: Mark[]; stops: Stop[] | number[]; readingLines: number;
  positions?: Positions;
  curve?: (i: number, positions: Positions) => string;
  stop?: (k: number, positions: Positions) => Stop;
}
