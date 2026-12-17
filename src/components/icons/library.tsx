/*
 * Phase 23 Library and desk-search icons (design/phase23/icons). Kept apart from ./index so they load with the
 * lazy Library and search chunks rather than with the entry (fix-up R38). Same API as lucide-react.
 */
import { createLucideIcon } from 'lucide-react';

/** 置顶 · Pin. Library card menu “Pin” / “Unpin”; the Pinned tab; the selection bar. */
export const PinMark = /*#__PURE__*/ createLucideIcon('pin-mark', [["path",{"d":"M12 3.5 17 10l-5 6.5L7 10z","key":"pin-ma0"}],["path",{"d":"M4.5 20.5h15","key":"pin-ma1"}]]);

/** 分组 · Collections. Library card menu “Collections…”; the selection bar; palette “Library › <collection>” rows. */
export const Collections = /*#__PURE__*/ createLucideIcon('collections', [["path",{"d":"M3 9.5h18v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z","key":"collec0"}],["path",{"d":"M4.5 9.5V7.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2","key":"collec1"}],["path",{"d":"M11.5 9.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v4.5","key":"collec2"}],["path",{"d":"M7 15h10","key":"collec3"}]]);

/** 保留在本机 · Keep on this device. Library card menu “Keep on this device” (a checked menu item); the card’s kept note. */
export const KeepOnDevice = /*#__PURE__*/ createLucideIcon('keep-on-device', [["path",{"d":"M3 13v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6","key":"keep-o0"}],["path",{"d":"M7.5 16.5V4.5A1.5 1.5 0 0 1 9 3h5l3.5 3.5v10","key":"keep-o1"}],["path",{"d":"M14 3v3.5h3.5","key":"keep-o2"}],["path",{"d":"M10.5 10.5h4","key":"keep-o3"}]]);

/** 不在本机 · Not on this device. Library filter “Not on this device”; the desk-search preview for a result whose file isn’t here. */
export const NotOnDevice = /*#__PURE__*/ createLucideIcon('not-on-device', [["path",{"d":"M5.5 8V4.5A1.5 1.5 0 0 1 7 3h2","key":"not-on0"}],["path",{"d":"M12.5 3h1.5l4.5 4.5V9","key":"not-on1"}],["path",{"d":"M14 3v4.5h4.5","key":"not-on2"}],["path",{"d":"M18.5 12.5v3","key":"not-on3"}],["path",{"d":"M18.5 18.5v1A1.5 1.5 0 0 1 17 21h-2","key":"not-on4"}],["path",{"d":"M11.5 21H7a1.5 1.5 0 0 1-1.5-1.5V18","key":"not-on5"}],["path",{"d":"M5.5 11.5v3","key":"not-on6"}]]);

/** 阅读记录 · Reading log. Library card menu “Reading log”; the log’s heading. */
export const ReadingLog = /*#__PURE__*/ createLucideIcon('reading-log', [["circle",{"cx":"5","cy":"6","r":"1.5","key":"readin0"}],["circle",{"cx":"5","cy":"12","r":"1.5","key":"readin1"}],["circle",{"cx":"5","cy":"18","r":"1.5","key":"readin2"}],["path",{"d":"M5 7.5v3","key":"readin3"}],["path",{"d":"M5 13.5v3","key":"readin4"}],["path",{"d":"M9.5 6h11","key":"readin5"}],["path",{"d":"M9.5 12h11","key":"readin6"}],["path",{"d":"M9.5 18h7","key":"readin7"}]]);

/** 全桌搜索 · Search the desk. Palette command “Search everything” (Ctrl/⌘ + Shift + F); Settings › Shortcuts row; the first-use hint. */
export const DeskSearch = /*#__PURE__*/ createLucideIcon('desk-search', [["path",{"d":"M7 5.5V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4","key":"desk-s0"}],["path",{"d":"M10 20.5H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1.5","key":"desk-s1"}],["circle",{"cx":"15.5","cy":"15.5","r":"3.5","key":"desk-s2"}],["path",{"d":"m18 18 3 3","key":"desk-s3"}]]);

/** 全文索引 · Full-text index. Settings › Reading › “Index the full text of cached documents”; the Full text scope’s status line. */
export const TextIndex = /*#__PURE__*/ createLucideIcon('text-index', [["rect",{"x":"4","y":"3","width":"13","height":"18","rx":"2","key":"text-i0"}],["path",{"d":"M17 7h2.5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H17","key":"text-i1"}],["path",{"d":"M7.5 8h6","key":"text-i2"}],["path",{"d":"M7.5 12h6","key":"text-i3"}],["path",{"d":"M7.5 16h4","key":"text-i4"}]]);
