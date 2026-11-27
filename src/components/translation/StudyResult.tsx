import { useState } from 'react';
import { Check, Copy, StickyNote } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { copyToClipboard } from '../../utils/clipboard';

export function StudyResponse({ content }: { content: string }) {
  const blocks = content.split(/(\x60{3}[^\n]*\n[\s\S]*?\x60{3}|\$\$[\s\S]+?\$\$)/g);
  return <div className="study-response" dir="auto">{blocks.map((block, index) => {
    if (!block) return null;
    if (index % 2 === 0) return <div key={index}>{block}</div>;
    const code = block.startsWith('$$') ? block.slice(2, -2) : block.slice(block.indexOf('\n') + 1, -3);
    return <pre key={index}><code>{code.trim()}</code></pre>;
  })}</div>;
}

export function StudyResultActions({ content, latex, save, saveLabel, copyLabel = 'app.copy' }: {
  content: string;
  latex?: string;
  save?: () => Promise<boolean>;
  saveLabel?: MessageKey;
  copyLabel?: MessageKey;
}) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useState<MessageKey>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const copy = async (text: string) => {
    setFeedback(await copyToClipboard(text) ? 'app.copied' : 'app.clipboardUnavailable');
  };

  return <>
    <div className="study-result-actions">
      {latex && <button type="button" className="button secondary" onClick={() => void copy(latex)}>
        <Copy />{t('phase7.copyLatex')}
      </button>}
      <button type="button" className="button secondary" onClick={() => void copy(content)}><Copy />{t(copyLabel)}</button>
      {save && saveLabel && <button type="button" className="button secondary" disabled={saving || saved}
        onClick={async () => {
          setSaving(true);
          try {
            const ok = await save();
            setSaved(ok);
            setFeedback(ok ? 'phase7.savedNote' : 'phase7.saveFailed');
          } catch {
            setFeedback('phase7.saveFailed');
          } finally {
            setSaving(false);
          }
        }}>{saved ? <Check /> : <StickyNote />}{t(saveLabel)}</button>}
    </div>
    {feedback && <p className="translation-feedback" role="status">{t(feedback)}</p>}
  </>;
}
