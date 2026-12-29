import { createContext, lazy, memo, Suspense, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, StickyNote } from 'lucide-react';
import { useI18n } from '../../i18n';
import { readBlocks, type TextBlock } from '../../core/assistant/setText';
import { linkWords, type Linked } from '../../core/plates/words';
import type { MessageKey } from '../../i18n';
import { copyToClipboard } from '../../utils/clipboard';
import { useTransientState } from '../../utils/useTransientState';
import { LinkedContext } from '../plates/host';
import { pressPart, pressWord, preview, release } from '../plates/words';
import { SourceCiteContext } from './sourceCite';
import { MathFormula } from './MathFormula';
import { Ornament } from '../ornaments/Ornament';
import { IconButton, CopyStateIcon, useCopyConfirmation } from '../layout/controls';

const inlineToken = /\\([\\`*$])|`([^`\n]+)`|(?<!\$)\$(?![\s$])([^$\n]*?[^\s$])\$(?![\d$])|\*\*(\S(?:[^\n]*?\S)?)\*\*|\*(?!\*)([^*\s](?:[^*\n]*?[^*\s])?)\*(?!\*)|\[p\. ?(\d+)\]|\[([^\[\]\n]+)\]\(#([^\s()@]+)(?:@(-?\d+\.\d+))?\)|\[(s\d+(?:\s*[,;，；、]\s*s\d+)*)\]/g;

/** Set by the chat and the notebook: a `[p. N]` citation opens that page. Elsewhere it stays plain text. */
export const PageCiteContext = createContext<((page: number) => void) | null>(null);

export { SourceCiteContext };

function SourceCites({ children }: { children: string }) {
  const cited = useContext(SourceCiteContext);
  if (!cited) return `[${children}]`;
  return children.match(/\d+/g)!.map(id => Number(id) - 1).map((n, i) => cited.sources[n] &&
    <button key={i} type="button" className="page-cite" onClick={() => cited.open(n)}>p. {cited.sources[n].page}</button>);
}

function PageCite({ page, children }: { page: number; children: string }) {
  const open = useContext(PageCiteContext);
  return open ? <button type="button" className="page-cite" onClick={() => open(page)}>p. {page}</button> : children;
}

/** `linkWords` gave it a plate, so it is there to press. aria-pressed changes in place, never by drawing again. */
function PlateWord({ part, at, children }: { part: string; at: string; children: string }) {
  return <button type="button" className="plate-word" data-word={part} data-at={at} aria-pressed={false}
    onPointerEnter={e => preview(e.currentTarget, true)} onPointerLeave={e => preview(e.currentTarget, false)}
    onFocus={e => preview(e.currentTarget, true)} onBlur={e => preview(e.currentTarget, false)}
    onClick={e => pressWord(e.currentTarget)}
    onKeyDown={e => { if (e.key === 'Escape' && release(e.currentTarget)) e.stopPropagation(); }}>{children}</button>;
}

function inline(text: string, inCell = false): ReactNode[] {
  const parts: ReactNode[] = [];
  const plain = (value: string) => inCell ? value.replaceAll('\\|', '|') : value;
  let end = 0;
  for (const match of text.matchAll(inlineToken)) {
    const [token, escaped, code, latex, bold, italic, page, label, part, at, sources] = match;
    const key = match.index;
    parts.push(plain(text.slice(end, key)));
    if (escaped) parts.push(escaped);
    else if (code) parts.push(<code key={key}>{code}</code>);
    else if (latex) parts.push(<MathFormula key={key} latex={latex} />);
    else if (bold) parts.push(<strong key={key}>{inline(bold, inCell)}</strong>);
    else if (label) parts.push(at ? <PlateWord key={key} part={part} at={at}>{label}</PlateWord> : label);
    else if (sources) parts.push(<SourceCites key={key}>{sources}</SourceCites>);
    else if (page) parts.push(<PageCite key={key} page={Number(page)}>{token}</PageCite>);
    else parts.push(<em key={key}>{inline(italic, inCell)}</em>);
    end = key + token.length;
  }
  parts.push(plain(text.slice(end)));
  return parts;
}

// Keep the shell's already-loaded dependencies out of the lazy import's preload list.
const plateUI = { SourceCiteContext, IconButton, Ornament, useI18n, pressPart, release };
export type PlateUI = typeof plateUI;
const Plate = lazy(() => import('../plates/Plate'));

function renderBlock(block: TextBlock, n = 0): ReactNode {
  const { key, kind } = block;
  if (kind === 'plate' || kind === 'mermaid') return <Suspense fallback={<div aria-hidden="true" style={{ aspectRatio: '16 / 9', maxHeight: 340 }} />}>
    <Plate source={block.text} closed={block.closed} n={n} mermaid={kind === 'mermaid'} ui={plateUI} />
  </Suspense>;
  if (kind === 'math') return <MathFormula key={key} latex={block.text} displayMode />;
  if (kind === 'code') return <pre key={key} className="scroll-area"><code>{block.text}</code></pre>;
  if (kind === 'table') {
    const cell = (text: string, column: number, Tag: 'th' | 'td') =>
      <Tag key={column} scope={Tag === 'th' ? 'col' : undefined} className={block.numeric[column] ? 'numeric' : undefined}>
        {inline(text, true)}
      </Tag>;
    return <div key={key} className="study-table scroll-area" tabIndex={0}>
      <table>
        <thead><tr>{block.header.map((text, i) => cell(text, i, 'th'))}</tr></thead>
        <tbody>{block.rows.map((row, j) => <tr key={j}>{row.map((text, i) => cell(text, i, 'td'))}</tr>)}</tbody>
      </table>
    </div>;
  }
  if (kind === 'list') {
    const List = block.start === undefined ? 'ul' : 'ol';
    return <List key={key} start={block.start}>
      {block.items.map((item, offset) => <li key={offset}>{inline(item.text)}{item.children.map(child => renderBlock(child))}</li>)}
    </List>;
  }
  const Tag = kind;
  return <Tag key={key}>{inline(block.text)}</Tag>;
}

const AnswerBlock = memo(function AnswerBlock({ block, n }: { block: TextBlock; n?: number }) {
  return renderBlock(block, n);
});

/** `section` is this text as its sheet section links it. An answer on its own links its words to its own plates. */
export function StudyResponse({ content: source, section }: { content: string; section?: Linked }) {
  const { text: content, linked } = section ?? linkWords([source])[0];
  const [parsed, setParsed] = useState(() => readBlocks(content));
  if (parsed.content !== content) {
    // Keep the snapshot local to this render, including interrupted or retried streams.
    setParsed(readBlocks(content, parsed));
    return null;
  }
  let n = 0, mermaid = 0;
  return <LinkedContext value={linked}><div className="study-response" dir="auto">
    {parsed.blocks.map(block => <AnswerBlock key={block.key} block={block} n={block.kind === 'plate' ? n++ : block.kind === 'mermaid' ? mermaid++ : undefined} />)}
  </div></LinkedContext>;
}

export function StudyResultActions({ content, latex, save, saveLabel, copyLabel = 'app.copy' }: {
  content: string;
  latex?: string;
  save?: () => Promise<boolean>;
  saveLabel?: MessageKey;
  copyLabel?: MessageKey;
}) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useTransientState<MessageKey>();
  const [latexCopied, confirmLatex] = useCopyConfirmation();
  const [contentCopied, confirmContent] = useCopyConfirmation();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const copy = async (text: string, confirm: () => void) => {
    setFeedback();
    const copied = await copyToClipboard(text);
    if (copied) confirm();
    setFeedback(copied ? 'app.copied' : 'app.clipboardUnavailable', copied);
  };

  return <>
    <div className="study-result-actions">
      {latex && <button type="button" className="button secondary" onClick={() => void copy(latex, confirmLatex)}>
        <CopyStateIcon copied={latexCopied} />{t('phase7.copyLatex')}
      </button>}
      <button type="button" className="button secondary" onClick={() => void copy(content, confirmContent)}>
        <CopyStateIcon copied={contentCopied} />{t(copyLabel)}
      </button>
      {save && saveLabel && <button type="button" className="button secondary" disabled={saving || saved}
        onClick={async () => {
          setFeedback();
          setSaving(true);
          try {
            const ok = await save();
            setSaved(ok);
            setFeedback(ok ? 'phase7.savedNote' : 'phase7.saveFailed', ok);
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
