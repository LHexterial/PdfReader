import type { DetectedCitation } from '../../types/citation';

/**
 * Detection results kept in memory per document id, shared by Cite this paper and the paper overview so a paper's
 * first pages are read once (R26: nothing here is stored or synced).
 */
export const detectedCitations = new class extends Map<string, DetectedCitation> {
  override set(id: string, value: DetectedCitation) {
    super.set(id, value);
    if (this.size > 16) this.delete(this.keys().next().value!);
    return this;
  }
}();
