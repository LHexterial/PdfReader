import { createContext } from 'react';

/** Chat excerpts use text and kept anchors use quote. Indices refer to this block's sources. */
export const SourceCiteContext = createContext<{
  sources: readonly { page: number; text?: string; quote?: string }[];
  open: (index: number) => void;
} | null>(null);
