import type { ToolReceipt } from '../../core/assistant/chat';
import { useI18n } from '../../i18n';

const labels = {
  en: {
    names: { read_page: 'Read page', search_document: 'Search PDF', propose_highlights: 'Highlights',
      propose_notes: 'Comments', propose_bookmarks: 'Bookmarks', propose_reading_notes: 'Reading notes',
      propose_text_revision: 'Revision', get_view_state: 'Current view', list_tabs: 'Open tabs', go_to: 'Page', set_zoom: 'Zoom',
      set_view_mode: 'Page layout', split_view: 'Split view', switch_tab: 'Tab', focus_pane: 'Pane',
      set_reading_preferences: 'Setting', close_saved_tab: 'Close tab', restore_tab: 'Restore tab', undo_actions: 'Undo', save_layout: 'Save layout' },
    title: 'Tool activity', reading: 'Reading…', found: 'Excerpts found', checked: 'Checked', done: 'Done', validated: 'Suggestions checked',
    invalid: 'Invalid input or source', rejected: 'Tool request rejected', skipped: 'Not run', failed: 'Could not finish',
    corrected: 'A plate was corrected', uncorrected: 'The plate could not be corrected',
    unread: 'The action could not be read. Not run',
    tooLong: 'The request is too long for this model. Try a smaller selection.',
    shortened: 'Earlier messages were left out to fit this model.',
    emptyRetry: 'The service returned no answer. Retrying once with the passages already read.',
    fallback: 'The service rejected the tool request. Retrying with text only.',
  },
  'zh-CN': {
    names: { read_page: '读取页面', search_document: '检索 PDF', propose_highlights: '高亮',
      propose_notes: '批注', propose_bookmarks: '书签', propose_reading_notes: '阅读笔记',
      propose_text_revision: '文字修订', get_view_state: '当前视图', list_tabs: '打开的标签页', go_to: '页码', set_zoom: '缩放',
      set_view_mode: '页面布局', split_view: '分屏', switch_tab: '标签页', focus_pane: '窗格',
      set_reading_preferences: '设置', close_saved_tab: '关闭标签页', restore_tab: '恢复标签页', undo_actions: '撤销', save_layout: '保存布局' },
    title: '工具执行记录', reading: '读取中…', found: '找到片段', checked: '已查看', done: '已完成', validated: '建议通过校验',
    invalid: '参数或来源无效', rejected: '已拒绝工具请求', skipped: '未执行', failed: '未完成',
    corrected: '已修正一幅图版', uncorrected: '未能修正图版',
    unread: '操作指令无法识别，未执行',
    tooLong: '请求超过模型的长度上限，请缩小选区后重试',
    shortened: '为适应该模型的上下文长度，已省略较早的消息',
    emptyRetry: '服务返回空回复，已用现有片段重试一次',
    fallback: '服务未接受本次工具请求，已改用纯文字重试',
  },
};

export function ToolReceipts({ items, stopped }: { items: ToolReceipt[]; stopped: boolean }) {
  const { locale } = useI18n();
  const copy = labels[locale];
  return <ul className="chat-receipts" aria-label={copy.title} aria-live="polite">
    {items.map(({ name, state, count, total, detail }, i) => {
      const title = Object.hasOwn(copy.names, name) && copy.names[name as keyof typeof copy.names];
      const status = stopped && state === 'reading' ? 'failed' : state;
      return <li key={i} data-state={status}>
        {title && <><span>{title}</span><span className="outline-leader" aria-hidden="true" /></>}
        <span>{detail ?? copy[status]}{count !== undefined && ` · ${count}`}{total !== undefined && `/${total}`}</span>
      </li>;
    })}
  </ul>;
}
