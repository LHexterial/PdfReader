import { useState } from 'react';
import {
  BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis,
  File, FolderOpen, Keyboard, Minus, Moon, MoveHorizontal, PanelLeft, PanelRight, Plus, RotateCw, Scan, Search, Settings2, Sun, X,
} from 'lucide-react';
import { MAX_SCALE, MIN_SCALE, normalizeRotation, stepScale } from '../../core/pdf/zoom';
import { useReaderStore } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import type { ReadingTheme, Rotation } from '../../types';
import { IconButton, Popover } from './controls';
import { AnnotationTools } from '../annotations/AnnotationTools';

const themes = [
  { id: 'light', label: 'Paper', Icon: Sun },
  { id: 'sepia', label: 'Sepia', Icon: BookOpen },
  { id: 'dark', label: 'Dark', Icon: Moon },
] as const;

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><BookOpen size={16} /></span>;
}

export function TopBar({ openPicker, openSearch, openShortcuts }: {
  openPicker: () => void; openSearch: () => void; openShortcuts: () => void;
}) {
  const { state, setPreferences, goToPage, closeDocument, setLeftTab } = useReaderStore();
  const translations = useTranslationActions();
  const { preferences, currentPage, effectiveScale, opened } = state;
  const { leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation, darkPdfInvert } = preferences;
  const count = opened?.docMeta.numPages ?? 1;
  const activeTheme = themes.find(({ id }) => id === theme) ?? themes[0];
  const ThemeIcon = activeTheme.Icon;
  const searchOpen = leftSidebarOpen && state.leftTab === 'search';
  const zoom = (direction: 1 | -1) => setPreferences({
    fitMode: 'manual', scale: stepScale(effectiveScale, direction),
  });
  const toggleSpread = () => setPreferences({ viewMode: viewMode === 'single' ? 'double' : 'single' });
  const turn = () => setPreferences({ rotation: normalizeRotation(rotation + 90) as Rotation });
  const setTheme = (next: ReadingTheme) => setPreferences({ theme: next });

  return (
    <header className="top-bar">
      <div className="toolbar-left">
        {opened && <IconButton label={leftSidebarOpen ? 'Hide navigation' : 'Show navigation'}
          aria-controls="navigation-sidebar" aria-expanded={leftSidebarOpen}
          onClick={() => setPreferences({ leftSidebarOpen: !leftSidebarOpen })}><PanelLeft /></IconButton>}
        {opened
          ? <button className="wordmark" type="button" title="Back to reading desk" onClick={closeDocument}>
              <BrandMark /><span>LexiPDF</span>
            </button>
          : <div className="wordmark"><BrandMark /><span>LexiPDF</span></div>}
        {opened && <>
          <span className="toolbar-divider document-divider" />
          <span className="document-chip" title={opened.docMeta.name}>
            <File /><span>{opened.docMeta.name}</span>
            <IconButton label="Close document" className="close-document" onClick={closeDocument}><X /></IconButton>
          </span>
        </>}
        <IconButton label="Open local PDF" onClick={openPicker}><FolderOpen /></IconButton>
      </div>

      {opened && <div className="toolbar-center" role="group" aria-label="Page and zoom controls">
        <div className="page-navigation">
          <IconButton label="Previous page" className="page-arrow" disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}><ChevronLeft /></IconButton>
          <PageNumber current={currentPage} count={count} go={goToPage} />
          <IconButton label="Next page" className="page-arrow" disabled={currentPage >= count}
            onClick={() => goToPage(currentPage + 1)}><ChevronRight /></IconButton>
        </div>
        <span className="toolbar-divider" />
        <div className="zoom-controls">
          <IconButton label="Zoom out" disabled={effectiveScale <= MIN_SCALE} onClick={() => zoom(-1)}><Minus /></IconButton>
          <button type="button" className="zoom-label" title="Reset zoom to 100%" onClick={() => setPreferences({
            fitMode: 'manual', scale: 1,
          })}>{Math.round(effectiveScale * 100)}%</button>
          <IconButton label="Zoom in" disabled={effectiveScale >= MAX_SCALE} onClick={() => zoom(1)}><Plus /></IconButton>
        </div>
        <div className="wide-view-controls">
          <IconButton label="Fit width" aria-pressed={fitMode === 'fit-width'} onClick={() => setPreferences({ fitMode: 'fit-width' })}>
            <MoveHorizontal />
          </IconButton>
          <IconButton label="Fit page" aria-pressed={fitMode === 'fit-page'} onClick={() => setPreferences({ fitMode: 'fit-page' })}>
            <Scan />
          </IconButton>
          <span className="toolbar-divider" />
          <IconButton label="Two-page view" aria-pressed={viewMode === 'double'} onClick={toggleSpread}><BookOpenText /></IconButton>
          <IconButton label="Rotate clockwise" onClick={turn}><RotateCw /></IconButton>
        </div>
        <Popover className="compact-view-controls" label="View options" trigger={<Ellipsis />}>
          {(dismiss) => <>
            <button type="button" aria-pressed={fitMode === 'fit-width'} onClick={() => {
              setPreferences({ fitMode: 'fit-width' }); dismiss();
            }}><MoveHorizontal /> Fit width</button>
            <button type="button" aria-pressed={fitMode === 'fit-page'} onClick={() => {
              setPreferences({ fitMode: 'fit-page' }); dismiss();
            }}><Scan /> Fit page</button>
            <button type="button" aria-pressed={viewMode === 'double'} onClick={() => {
              toggleSpread(); dismiss();
            }}><BookOpenText /> Two-page view</button>
            <button type="button" onClick={() => { turn(); dismiss(); }}><RotateCw /> Rotate clockwise</button>
          </>}
        </Popover>
      </div>}

      <div className="toolbar-right">
        {opened && <AnnotationTools opened={opened} />}
        <IconButton label="Translation settings" onClick={translations.openSettings}><Settings2 /></IconButton>
        {opened && <IconButton label="Find in document" aria-pressed={searchOpen}
          onClick={searchOpen ? () => setLeftTab('outline') : openSearch}><Search /></IconButton>}
        <Popover label="Reading theme" trigger={<><ThemeIcon /><span className="theme-label">{activeTheme.label}</span>
          <ChevronDown className="theme-chevron" /></>}>
          {() => <>
            <div className="popover-heading">Reading theme</div>
            {themes.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
                <span className={`theme-swatch ${id}`} aria-hidden="true" />{label}
                {theme === id && <Check className="theme-check" />}
              </button>
            ))}
            {theme === 'dark' && <label className="invert-setting">
              <span>Invert PDF colors</span>
              <input type="checkbox" checked={darkPdfInvert}
                onChange={(event) => setPreferences({ darkPdfInvert: event.target.checked })} />
            </label>}
          </>}
        </Popover>
        <IconButton label="Keyboard shortcuts" aria-haspopup="dialog" aria-keyshortcuts="?"
          onClick={openShortcuts}><Keyboard /></IconButton>
        {opened && <>
          <span className="toolbar-divider right-divider" />
          <IconButton label={rightInspectorOpen ? 'Hide inspector' : 'Show inspector'}
            aria-controls="reader-inspector" aria-expanded={rightInspectorOpen}
            onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}><PanelRight /></IconButton>
        </>}
      </div>
    </header>
  );
}

function PageNumber({ current, count, go }: { current: number; count: number; go: (page: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <form className="page-field" onSubmit={(event) => {
    event.preventDefault();
    if (draft?.trim()) go(Number(draft));
    setDraft(null);
    event.currentTarget.querySelector('input')?.blur();
  }}>
    <input aria-label="Page number" type="text" inputMode="numeric" autoComplete="off"
      style={{ width: `${Math.max(2, String(count).length)}ch` }} value={draft ?? current}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, ''))}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.blur();
      }} />
    <span aria-label={`of ${count} pages`}>/ {count}</span>
  </form>;
}
