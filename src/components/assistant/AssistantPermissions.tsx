import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { useOptionalReaderActions } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import type { ChatSession } from '../../store/chatSession';
import type { AiProviderConfig } from '../../types';
import type { OpenDocument } from '../../store/readerState';
import { ChevronDown } from 'lucide-react';
import { useModalDialog } from '../../utils/presence';
import './permissions.css';

const labels = {
  en: {
    title: 'AI permissions · current chat', hint: 'Open the AI tab of a PDF to manage its chat permissions.',
    read: 'Read only', standard: 'Standard · review changes', advanced: 'Advanced permissions',
    enable: 'Enable full control', stop: 'Stop and downgrade', save: 'Enable AI and save the connection first.',
    scope: 'Allow automatic text highlights for this PDF',
    risk: 'Full control disclaimer',
    terms: 'AI may misinterpret requests and highlight the wrong text without asking again. Authorized excerpts or whole pages may go to the service below and incur API charges. Undo cannot retrieve sent data or reverse charges.',
    limits: '30 minutes in this chat · up to 20 highlights per request. Use “Highlight this page” for automatic changes. PDF access still requires permission. Other edits require review.',
    accept: 'I understand these risks and agree to this scope and duration.',
    confirm: 'Confirm full control', instant: 'Permissions take effect immediately. Closing settings does not undo them.',
    failure: 'The chat changed or is busy. Try again.',
    readAbout: 'AI can answer and search, but it cannot turn pages or change anything.',
    standardAbout: 'AI can move the view. Every highlight, comment or revision waits for your tick.',
    fullAbout: 'Full control is on for this PDF. “Highlight this page” applies without asking.',
    service: 'Service', document: 'Document',
  },
  'zh-CN': {
    title: 'AI 权限 · 当前对话', hint: '请先打开一份 PDF 的 AI 标签页，再设置该对话的权限',
    read: '只读', standard: '标准 · 修改前核对', advanced: '高级权限',
    enable: '开启完全控制', stop: '停止并降权', save: '请先启用 AI 并保存连接设置',
    scope: '允许自动高亮这份 PDF 中的文字',
    risk: '开启完全控制前，请阅读免责声明',
    terms: 'AI 可能误解指令，无需再次询问就会高亮错误的文字。已授权的片段或整页文本可能发送至下方服务商并产生 API 费用。撤销无法收回已发送的数据或已产生的费用',
    limits: '仅限当前对话 30 分钟，每次最多 20 条高亮。使用「高亮本页重点」触发自动应用。读取 PDF 仍需授权，其他修改仍须核对',
    accept: '我已理解风险，同意本次授权范围和有效期',
    confirm: '确认开启完全控制', instant: '权限立即生效，关闭设置不会撤销授权',
    failure: '对话已变更或正在执行任务，请重试',
    readAbout: 'AI 可以回答和检索，但不能翻页，也不能修改任何内容',
    standardAbout: 'AI 可以调整视图；每条高亮、批注或修订都要由你勾选后才会应用',
    fullAbout: '这份 PDF 已开启完全控制，「高亮本页重点」会直接应用',
    service: '服务商', document: '文档',
  },
};

type Props = { ai: AiProviderConfig; disabled: boolean };
export function AssistantPermissions(props: Props) {
  const { locale } = useI18n();
  const doc = useOptionalReaderActions()?.getOpenedDocument();
  const chats = useTranslationActions().chats;
  const chat = doc && chats.get(doc.docMeta.id);
  return <section className="translation-setting-section">
    <h3>{labels[locale].title}</h3>
    {chat && doc ? <Modes key={doc.instance} {...props} chat={chat} doc={doc} /> : <p>{labels[locale].hint}</p>}
  </section>;
}

function Modes({ ai, disabled, chat, doc }: Props & { chat: ChatSession; doc: OpenDocument }) {
  const { locale } = useI18n();
  const copy = labels[locale];
  const reader = useOptionalReaderActions();
  const { readOnly, fullUntil, loading } = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
  const [checked, check] = useState(false);
  const [show, open] = useState(false);
  const [failed, fail] = useState(false);
  return <div className="permission-modes">
    {fullUntil ? <>
      <p>{copy.fullAbout}</p>
      <button type="button" className="button secondary" onClick={chat.downgrade}>{copy.stop}</button>
    </> : <>
      <div className="locale-segments" role="group" aria-label={copy.title}>
        {[true, false].map(value => <button key={String(value)} type="button" aria-pressed={readOnly === value}
          onClick={() => { if (readOnly !== value) chat.setReadOnly(value); }}>{value ? copy.read : copy.standard}</button>)}
      </div>
      <p>{readOnly ? copy.readAbout : copy.standardAbout}</p>
      <details>
        <summary>{copy.advanced}<ChevronDown aria-hidden="true" /></summary>
        <div>
          <label className="permission-consent">
            <input type="checkbox" className="pencil-tick" checked={checked} onChange={e => check(e.target.checked)} />
            <span>{copy.scope}</span>
          </label>
          {disabled && <p>{copy.save}</p>}
          <button type="button" className="button secondary" disabled={disabled || loading || !checked}
            onClick={() => { fail(false); open(true); }}>{copy.enable}</button>
          {failed && <p role="alert">{copy.failure}</p>}
        </div>
      </details>
      {show && !disabled && checked && <Disclaimer ai={ai} doc={doc} close={confirm => {
        open(false);
        if (!confirm) return;
        check(false);
        if (reader?.getOpenedDocument()?.instance !== doc.instance || !chat.enableHighlights(doc, ai)) fail(true);
      }} />}
    </>}
    <p className="permission-note">{copy.instant}</p>
  </div>;
}

function Disclaimer({ ai, doc, close }: { ai: AiProviderConfig; doc: OpenDocument; close: (confirm: boolean) => void }) {
  const { locale, t } = useI18n();
  const copy = labels[locale];
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [accepted, accept] = useState(false);
  useModalDialog(ref);
  useLayoutEffect(() => { cancel.current?.focus(); }, []);
  return <dialog ref={ref} className="password-dialog assistant-risk scroll-area" aria-labelledby="assistant-risk-title"
    onCancel={e => { e.stopPropagation(); e.preventDefault(); close(false); }}
    onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(false); }
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
    }}>
    <h2 id="assistant-risk-title">{copy.risk}</h2>
    <p>{copy.terms}</p>
    <dl>
      <dt>{copy.service}</dt><dd>{new URL(ai.baseUrl).host} · {ai.model}</dd>
      <dt>{copy.document}</dt><dd>{doc.docMeta.name}</dd>
    </dl>
    <p>{copy.limits}</p>
    <label className="permission-consent">
      <input type="checkbox" className="pencil-tick" checked={accepted} onChange={e => accept(e.target.checked)} />
      <span>{copy.accept}</span>
    </label>
    <div className="dialog-actions">
      <button type="button" ref={cancel} className="button secondary" onClick={() => close(false)}>{t('app.cancel')}</button>
      <button type="button" className="button primary" disabled={!accepted} onClick={() => close(true)}>{copy.confirm}</button>
    </div>
  </dialog>;
}
