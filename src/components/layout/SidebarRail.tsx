import { Bookmark, FolderOpen, Grid2X2, ListTree, Search } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useReaderActions } from '../../store/useReaderStore';
import { platformShortcut } from '../../utils/platformKeys';
import { Buffers } from '../icons/phase17';
import { IconButton } from './controls';

const railTabs = [
  { id: 'outline', key: 'nav.tabOutline', Icon: ListTree },
  { id: 'thumbnails', key: 'nav.tabPages', Icon: Grid2X2 },
  { id: 'bookmarks', key: 'nav.tabBookmarks', Icon: Bookmark },
] as const satisfies readonly { id: string; key: MessageKey; Icon: unknown }[];

/** The collapsed navigation sidebar (§2.5.2): a 52px column of icons that opens the panel on the chosen tab. */
export function SidebarRail({ openPicker, openSearch, tabCount, tabsVisible, buffersOpen = false, onOpenBuffers }: {
  openPicker: () => void;
  openSearch: () => void;
  tabCount: number;
  tabsVisible: boolean;
  buffersOpen?: boolean;
  onOpenBuffers: (anchor: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const { setLeftTab } = useReaderActions();
  return <nav className="sidebar-rail" aria-label={t('rail.label')}>
    <IconButton data-tip-placement="right" label={t('buffers.openList')} className="rail-buffers" disabled={tabCount === 0} data-tip-detail={!tabCount ? t('tip.disabledNoDocument') : undefined} aria-haspopup="dialog"
      aria-pressed={buffersOpen} aria-expanded={buffersOpen}
      onClick={(event) => onOpenBuffers(event.currentTarget)}>
      <Buffers aria-hidden="true" />
      {!tabsVisible && tabCount > 0 && <span className="rail-badge" aria-hidden="true">{tabCount}</span>}
    </IconButton>
    {railTabs.map(({ id, key, Icon }) => <IconButton data-tip-placement="right" key={id} label={t(key)}
      aria-controls="navigation-sidebar" aria-expanded={false} onClick={() => setLeftTab(id)}><Icon /></IconButton>)}
    <IconButton data-tip-placement="right" label={t('nav.tabSearch')} shortcutHint={platformShortcut('Ctrl / ⌘ + F')} onClick={openSearch}><Search /></IconButton>
    <span className="rail-spacer" />
    <IconButton data-tip-placement="right" label={t('topbar.openLocal')} shortcutHint={platformShortcut('Ctrl / ⌘ + O')} onClick={openPicker}><FolderOpen /></IconButton>
  </nav>;
}
