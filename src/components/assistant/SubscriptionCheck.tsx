import { useState } from 'react';
import { useI18n } from '../../i18n';
import './permissions.css';

const labels = {
  en: {
    title: 'Subscription accounts · Offline only',
    description: 'Sign-in is disabled. This check uses built-in samples without accessing accounts, API keys, documents or the network.',
    run: 'Run offline check', running: 'Checking…', pass: 'Passed', fail: 'Failed',
    responses: 'ChatGPT · Sample stream', acp: 'Google ACP · Reject file request',
  },
  'zh-CN': {
    title: '订阅账号 · 仅离线自检',
    description: '登录尚未开放。自检只使用内置样例，不访问账号、API 密钥、文档或网络',
    run: '运行离线自检', running: '正在检查…', pass: '通过', fail: '未通过',
    responses: 'ChatGPT · 模拟流式回复', acp: 'Google ACP · 拒绝文件请求',
  },
};

export function SubscriptionCheck() {
  const { locale } = useI18n();
  const copy = labels[locale];
  const check = window.lexipdfDesktop?.checkSubscriptionProtocols;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ responses: boolean; acp: boolean }>();
  if (!check) return null;

  async function run() {
    if (!check || busy) return;
    setBusy(true);
    setResult(undefined);
    const failed = { responses: false, acp: false };
    try { setResult(await check() ?? failed); }
    catch { setResult(failed); }
    finally { setBusy(false); }
  }
  return <section className="translation-setting-section" aria-labelledby="subscription-check-title">
    <h3 id="subscription-check-title">{copy.title}</h3>
    <p>{copy.description}</p>
    <div className="translation-setting-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={run}>
        {busy ? copy.running : copy.run}
      </button>
    </div>
    {result && <div role="status" className="subscription-results">
      <p data-ok={result.responses}>{copy.responses} · {result.responses ? copy.pass : copy.fail}</p>
      <p data-ok={result.acp}>{copy.acp} · {result.acp ? copy.pass : copy.fail}</p>
    </div>}
  </section>;
}
