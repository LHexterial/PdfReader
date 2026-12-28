export interface Axis { label?: string; log: boolean; min?: number; max?: number }
export interface Param { id: string; label: string; min: number; max: number; step: number; value: number; at: number }
interface Common { v: 1; title: string; caption?: string; origin: 'paper' | 'illustration'; cites: number[]; approximate: boolean; x: Axis; y: Axis }
export interface FunctionPlate extends Common { type: 'function'; params: Param[]; curves: { id: string; label: string; expr: string; main: boolean }[] }
export interface ChartPlate extends Common { type: 'chart'; mark: 'line' | 'bar' | 'scatter' | 'area'; highlight?: string;
  series: { id: string; label: string; main: boolean; points: [x: number | string, y: number | null][] }[] }
export type PlateData = FunctionPlate | ChartPlate;
export type PlateResult = { plate: PlateData; problems?: undefined; later?: undefined }
  | { problems: string[]; plate?: undefined; later?: undefined } | { later: 'version' | 'type'; plate?: undefined; problems?: undefined };
export type Positions = Readonly<Record<string, number>>;
