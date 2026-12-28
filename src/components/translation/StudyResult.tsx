import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, StickyNote } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { copyToClipboard } from '../../utils/clipboard';
import { useTransientState } from '../../utils/useTransientState';
import { MathFormula } from './MathFormula';
import { CopyStateIcon, useCopyConfirmation } from '../layout/controls';

const inlineToken = /\\([\\`*$])|`([^`\n]+)`|(?<!\$)\$(?![\s$])([^$\n]*?[^\s$])\$(?![\d$])|\*\*(\S(?:[^\n]*?\S)?)\*\*|\*(?!\*)([^*\s](?:[^*\n]*?[^*\s])?)\*(?!\*)|\[p\. ?(\d+)\]/g;

/** Set by the chat and the notebook: a `[p. N]` citation opens that page. Elsewhere it stays plain text. */
export const PageCiteContext = createContext<((page: number) => void) | null>(null);

function PageCite({ page, children }: { page: number; children: string }) {
  const open = useContext(PageCiteContext);
  return open ? <button type="button" className="page-cite" onClick={() => open(page)}>p. {page}</button> : children;
}

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(inlineToken)) {
    const [token, escaped, code, latex, bold, italic, page] = match;
    const key = match.index;
    parts.push(text.slice(end, key));
    if (escaped) parts.push(escaped);
    else if (code) parts.push(<code key={key}>{code}</code>);
    else if (latex) parts.push(<MathFormula key={key} latex={latex} />);
    else if (bold) parts.push(<strong key={key}>{inline(bold)}</strong>);
    else if (page) parts.push(<PageCite key={key} page={Number(page)}>{token}</PageCite>);
    else parts.push(<em key={key}>{inline(italic)}</em>);
    end = key + token.length;
  }
  parts.push(text.slice(end));
  return parts;
}

const fence = /^ {0,3}(`{3,})[ \t]*([^\s`]*)[ \t]*$/;
const heading = /^ {0,3}(#{1,3})[ \t]+(.+)$/;
const bullet = /^ {0,3}[-*][ \t]+(.*)$/;
const numbered = /^ {0,3}(\d+)\.[ \t]+(.*)$/;
const quote = /^ {0,3}>[ \t]?(.*)$/;
const blockPatterns = [fence, heading, bullet, numbered, quote];

function displayOpening(line: string) {
  for (const match of line.matchAll(/`[^`\n]*`|\\[\\$]|\$\$/g)) {
    if (match[0] === '$$') return match.index;
  }
  return -1;
}

function readDisplay(lines: string[], index: number, start: number) {
  const source: string[] = [];
  for (let lineNumber = index; lineNumber < lines.length; lineNumber++) {
    const line = lineNumber === index ? lines[index].slice(start + 2) : lines[lineNumber];
    if (lineNumber > index && fence.test(line)) return;
    const close = line.indexOf('$$');
    if (close >= 0) {
      source.push(line.slice(0, close));
      return { latex: source.join('\n').trim(), tail: line.slice(close + 2).trim(), next: lineNumber + 1 };
    }
    source.push(line);
  }
}

function markdownBlocks(content: string): ReactNode[] {
  const lines = content.split(/\r\n?|\n/);
  const blocks: ReactNode[] = [];
  let index = 0;
  const take = (pattern: RegExp, group = 1) => {
    const items: string[] = [];
    while (index < lines.length) {
      const match = pattern.exec(lines[index]);
      if (!match) break;
      items.push(match[group]);
      index++;
    }
    return items;
  };

  while (index < lines.length) {
    const key = index;
    const line = lines[index];
    const openingFence = fence.exec(line);
    const title = heading.exec(line);
    const order = numbered.exec(line);
    if (!line.trim()) index++;
    else if (openingFence) {
      const closingFence = new RegExp(`^ {0,3}\u0060{${openingFence[1].length},}[ \\t]*$`);
      const first = ++index;
      while (index < lines.length && !closingFence.test(lines[index])) index++;
      const source = lines.slice(first, index).join('\n');
      const closed = index < lines.length;
      if (closed && /^(latex|tex)$/i.test(openingFence[2])) {
        blocks.push(<MathFormula key={key} latex={source.trim()} displayMode />);
      } else blocks.push(<pre key={key} className="scroll-area"><code>{source}</code></pre>);
      if (closed) index++;
    } else if (title) {
      const Heading = (['h1', 'h2', 'h3'] as const)[title[1].length - 1];
      blocks.push(<Heading key={key}>{inline(title[2])}</Heading>);
      index++;
    } else if (bullet.test(line) || order) {
      const List = order ? 'ol' : 'ul';
      const items = order ? take(numbered, 2) : take(bullet);
      blocks.push(<List key={key} start={order ? Number(order[1]) : undefined}>
        {items.map((item, offset) => <li key={offset}>{inline(item)}</li>)}
      </List>);
    } else if (quote.test(line)) {
      blocks.push(<blockquote key={key}>{inline(take(quote).join('\n'))}</blockquote>);
    } else {
      const start = displayOpening(line);
      const formula = start < 0 ? undefined : readDisplay(lines, index, start);
      if (formula) {
        const lead = line.slice(0, start).trim();
        if (lead) blocks.push(<p key={`${key}:lead`}>{inline(lead)}</p>);
        blocks.push(<MathFormula key={key} latex={formula.latex} displayMode />);
        if (formula.tail) blocks.push(<p key={`${key}:tail`}>{inline(formula.tail)}</p>);
        index = formula.next;
        continue;
      }
      const paragraph = [line];
      index++;
      while (index < lines.length && lines[index].trim() && displayOpening(lines[index]) < 0
        && !blockPatterns.some((pattern) => pattern.test(lines[index]))) {
        paragraph.push(lines[index++]);
      }
      blocks.push(<p key={key}>{inline(paragraph.join('\n'))}</p>);
    }
  }
  return blocks;
}

export function StudyResponse({ content }: { content: string }) {
  return <div className="study-response" dir="auto">{markdownBlocks(content)}</div>;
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
