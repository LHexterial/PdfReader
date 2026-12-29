import { createContext } from 'react';
import type { Positions } from '../../core/plates/schema';
import type { FailedPlate } from '../../core/assistant/correction';

export interface PlateHost {
  /** The reply that writes this text is still running. */
  live?: boolean;
  /** Zero-based index within this fence language. Mermaid edits never count as JSON plates. */
  onSource?: (n: number, source: string, mermaid?: boolean) => void;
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

/** Connects a flowchart's mounted DOM to sheet revision motion without importing Dagre in PlateProof. */
export const flowRevisions = new WeakMap<HTMLElement, () => (() => void) | void>();
