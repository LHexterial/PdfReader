// Only an unambiguous, standalone navigation request can bypass document access.
export function navigationPage(question: string) {
  const match = /^(?:(?:请\s*)?(?:跳转?到|翻到|前往|打开)\s*第?\s*(\d+)\s*页|(?:please\s+)?(?:go to|jump to|open)\s+page\s+(\d+))[。.!！]?$/i.exec(question.trim());
  return match ? Number(match[1] ?? match[2]) : undefined;
}

// Constrain a split followed by an explicit destination. Never infer a page
// from an unrelated number (zoom, tab, pane or document title).
export function newPanePage(question: string) {
  const match = /(?:右边|右侧|右窗格|右边的窗格|下方|下边)\s*(?:打开|显示|跳到|切换到|翻到|放)\s*第?\s*(\d+)\s*页[。！!]?\s*$|\bpage\s+(\d+)\s+(?:on the right|in the (?:right|new|bottom) pane)[.!]?\s*$/i.exec(question);
  return match ? Number(match[1] ?? match[2]) : undefined;
}

export function asksForTaskUndo(question: string) {
  return /^(?:请(?:你)?(?:帮我)?)?(?:撤销|撤回|还原)(?:你)?(?:刚才|刚刚|上次|上一个任务|上一轮)(?:执行|完成|做)?的?(?:所有|全部)?(?:操作|修改|更改|任务)(?:[，,]\s*恢复到?(?:我)?原来的阅读状态)?[。！!]?$/u.test(question.trim())
    || /^(?:please )?undo (?:everything you did in (?:the )?(?:previous|last) task|(?:the |your )?(?:last|previous) task)(?: and restore my original reading (?:state|position|view))?[.!]?$/i.test(question.trim());
}

// Per message, including everything that continues after a confirmation.
export const budget = { rounds: 3, calls: 8 };

export interface ToolScope {
  navigation?: number;
  view?: readonly string[];
  read?: boolean;
  propose?: boolean;
  revise?: boolean;
  // Reader controls offered whatever the wording. Read-only chats get the queries.
  control?: 'query' | 'change';
  desktop?: boolean;
  // The PDF is open but not shared: the model may ask, only the reader can allow.
  access?: boolean;
}

export const viewQueries: readonly string[] = ['get_view_state', 'list_tabs'];

// Moving around the page saves nothing and one click restores it, so it never
// waits. The rest have a card or dialog of their own. A tool on neither list never runs.
const moves: readonly string[] = ['go_to', 'set_zoom', 'set_view_mode', 'split_view', 'switch_tab', 'focus_pane'];
const asking: readonly string[] = ['set_reading_preferences', 'close_saved_tab', 'restore_tab', 'save_layout'];
export const runsDirectly = (name: string) => moves.includes(name);
export const mayRun = (name: string) => runsDirectly(name) || asking.includes(name);

export type ToolKind = 'view' | 'navigation' | 'read' | 'propose' | 'revise' | 'access' | 'next' | 'undo';

export function permits(scope: ToolScope, kind: ToolKind, name: string) {
  if (scope.revise) return kind === 'revise';
  if (scope.navigation !== undefined) return kind === 'navigation';
  if (scope.view) return (kind === 'view' || kind === 'navigation') && scope.view.includes(name);
  if (kind === 'view' || kind === 'navigation') return scope.control === 'change' || (scope.control === 'query' && viewQueries.includes(name));
  if (kind === 'next' || kind === 'undo') return scope.control === 'change';
  return (kind === 'read' && !!scope.read) || (kind === 'propose' && !!scope.propose) || (kind === 'access' && !!scope.access);
}

// The model picks the tool, but a question about a control or a refusal never
// becomes a change, even when the model proposes one. A refusal covers what it
// names, so "go to page 4 but keep the theme" still turns the page.
const negated = /(?:不要|不用|无需|请勿|(?<![特区级类分个])别)[^，。；！？,.;!?]*|\b(?:do not|don['’]t|never|without)\b[^,.;!?，。；]*/gi;
const marking = /高亮|标|批注|注释|书签|笔记|添加|加|保存|存|记|写|\b(?:highlight|annotat|mark|bookmark|comment|note|add|sav|writ)/i;
const topics: Record<string, RegExp> = {
  set_reading_preferences: /主题|模式|颜色|配色|界面|\b(?:theme|colou?r|interface|dark|light|sepia)/i,
  set_zoom: /缩放|放大|缩小|大小|\b(?:zoom|size|larger|bigger|smaller|enlarg)/i,
  go_to: /跳|翻|页码|打开\s*第?\s*\d+\s*页|\b(?:jump|go|turn|mov|navigat|page)/i,
  set_view_mode: /单页|双页|布局|\b(?:single|double|layout)/i,
  split_view: /分屏|窗格|并排|左右两个窗口|上下两个窗口|\b(?:split|pane)/i,
  focus_pane: /窗格|\bpane/i,
  switch_tab: /标签页|\btab/i,
  close_saved_tab: /关|标签页|\b(?:clos|tab)/i,
  restore_tab: /恢复|标签页|\b(?:restor|reopen|tab)/i,
  save_layout: /布局|保存|\b(?:layout|sav)/i,
  undo_actions: /撤|恢复|还原|退回|\b(?:undo|revert|restor|roll)/i,
};
const answerOnly = /^(?:请)?(?:只|仅)(?:需|要)?(?:总结|解释|概括|回答|分析|说明|翻译)|^(?:please )?(?:only|just) (?:summari[sz]e|explain|answer|translate)\b/i;
const academic = /总结|解释|概括|回答|分析|说明|翻译|讲解|归纳|\b(?:summari[sz]e|explain|answer|translate|analy[sz]e)\b/i;
const navigationRequest = /翻到|跳到|跳转|前往|定位|打开|带我去|\b(?:go to|jump|take me|open|navigate|turn to)\b/i;
const everything = /(?:执行|进行|采取|做出?)\s*(?:任何|其它|其他)?\s*(?:操作|动作|变动|改变|修改)|\b(?:tak|perform|execut)\w*\s+(?:any |an? )?actions?\b|(?:改|动|调|做).{0,3}(?:任何|什么|东西|$)|\b(?:chang|touch|modify|do|apply)\w* (?:anything|a thing|any of|it\b)/i;
// Reader history cannot restore a sheet block. A separate reader undo
// in a mixed request still goes through the usual refusal and review checks.
export function sheetOnlyUndo(question: string) {
  const sheet = /研习稿|学习单|复习指南|学习指南|\b(?:sheets?|study guides?|worksheets?)\b/i;
  if (!sheet.test(question)) return false;
  return !question.split(/[,，。；;！!]|\band\b|然后|并且/i).some(part =>
    !sheet.test(part) && topics.undo_actions.test(part) &&
    /阅读器|阅读状态|缩放|分屏|标注|高亮|书签|主题|\b(?:reader|zoom|split|annotations?|highlights?|bookmarks?|theme)\b/i.test(part));
}
export function declines(question: string, tool: string, hasDocumentContent = false) {
  const s = question.trim();
  // A request for an explanation alone cannot authorize actions quoted in the source.
  if (answerOnly.test(s)) return true;
  // Once the model has read a passage, an academic question alone is not a
  // request to navigate or undo. Explicit mixed requests still work.
  if (hasDocumentContent && academic.test(s) && (runsDirectly(tool) || tool === 'undo_actions')) {
    const requested = tool === 'go_to' ? navigationRequest : topics[tool];
    if (!requested.test(s)) return true;
  }
  if (/^(?:(?:please )?(?:tell|show) me )?how (?:(?:do|can|could|would|should) (?:i|you|we)|to|does)\b[^.;?!]*[.?!]?$/i.test(s)
    || /^(?:请问)?(?:怎么|怎样|如何)(?:才能|可以)?(?:切换|更改|修改|设置|调整|打开|关闭|使用|高亮|标注|添加|保存|撤销|恢复|还原|把|将|在)[^。；？！]*[。？！?]?$/.test(s)) return true;
  const about = tool.startsWith('propose_') ? marking : topics[tool];
  // "Undo that, but don't touch anything of mine" is still a request to undo.
  const asksUndo = tool === 'undo_actions' && about.test(s.replace(negated, ''));
  return (s.match(negated) ?? []).some(part => about?.test(part) || (!asksUndo && everything.test(part)));
}

// The first automatic operation has a deliberately narrow grammar. A quoted
// instruction, a question or a compound request always goes through review.
export const pagePrompts = {
  en: 'Highlight up to three key sentences on the current page. Use exact quotes.',
  'zh-CN': '请高亮当前页最重要的原句，最多三句，逐字引用原文。',
};
export function requestsAutoHighlight(question: string) {
  return Object.values(pagePrompts).includes(question.trim()) ||
    /^(?:(?:请)?高亮(?:本页|当前页)(?:的)?(?:重点|关键句|核心观点)|(?:please )?highlight (?:this|the current) page)[。.!！]?$/i.test(question.trim());
}
