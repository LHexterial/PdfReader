import { createContext } from 'react';
import type { Positions } from '../../core/plates/schema';
import type { FailedPlate } from '../../core/assistant/correction';

export interface PlateHost {
  /** The reply that writes this text is still running. */
  live?: boolean;
  /** Present when the source may be edited. `n` is the plate's number in this text, from 0. */
  onSource?: (n: number, source: string) => void;
  /** The reader let go of a slider, or pressed Reset. */
  onMove?: (n: number, positions: Positions) => void;
  /** Positions kept outside the text. Only the chat has them. */
  positions?: (n: number) => Positions | undefined;
  /** Asks for a corrected plate. False when it failed. */
  onFix?: (n: number, failed: FailedPlate) => Promise<boolean>;
  /** The reader has changed this block. */
  edited?: boolean;
}
export const PlateHostContext = createContext<PlateHost>({});
