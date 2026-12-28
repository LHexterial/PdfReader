import type { HeldChange } from '../../core/sheet/apply';
import type { SheetBlock } from '../../core/sheet/model';
import { changedSpan } from '../../core/assistant/revision';
import { useI18n } from '../../i18n';
import { proofOf } from '../../store/sheetSession';
import { chatLabels } from '../assistant/labels';
import { ProofSheet } from '../assistant/ProofSheet';
import { sheetLabels } from './labels';

/** What a reply wants to do to the reader's own words, under the block it means. Nothing changes until they say so. */
export function SheetProof({ block, change, onAnswer }: { block: SheetBlock; change: HeldChange; onAnswer: (approve: boolean) => void }) {
  const { locale } = useI18n();
  const copy = chatLabels[locale];
  const proof = proofOf(block, change);
  if (!proof) return null;
  const { prefix, removed, added, suffix } = changedSpan(proof.before, proof.after);
  return <ProofSheet className="chat-revision sheet-proof" title={sheetLabels[locale].changed}>
    <h5>{copy.before}</h5>
    <p dir="auto">{prefix}<del>{removed}</del>{suffix}</p>
    {proof.after && <>
      <h5>{copy.after}</h5>
      <p dir="auto">{prefix}<ins>{added}</ins>{suffix}</p>
    </>}
    <footer className="proof-foot">
      <button className="button proof-dismiss" type="button" onClick={() => onAnswer(false)}>{copy.cancel}</button>
      <button className="button primary" type="button" onClick={() => onAnswer(true)}>{copy.applyRevision}</button>
    </footer>
  </ProofSheet>;
}
