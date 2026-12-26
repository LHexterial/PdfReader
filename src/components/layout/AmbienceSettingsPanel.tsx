import './glossary.css';
import { lazy, Suspense, useEffect, useId, useState } from 'react';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { formatBytes } from '../../utils/format';
import { Ornament } from '../ornaments/Ornament';
import type { ReactNode } from 'react';
import { toggleMarginNotes } from '../../store/marginNotesView';
import { TextSwitcher } from './switchers';
import { PanelRightDashed, Check, Minus, Plus } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { LAMP_DIM_RANGE, resolveAmbience, resolveBufferBarMode } from '../../store/readerState';
import { rememberLampMode } from '../../store/ambienceRuntime';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type {
  AmbiencePreferences, DarkPaperMode, EyeRestInterval, KeepFigureColors, LampMode, MotionPreference, QuoteFormat, ReadingGoal,
  ResolvedAmbience, RulerPreferences, TapZoneMode, UiLocaleSetting, WarmthSchedule,
} from '../../types';
import { GOAL_LIMITS } from '../../core/reading/session';
import { setReadingGoal, useReadingGoal } from '../../store/useReadingSessionStore';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { shallowEqual } from '../../store/useReaderStore';
import { isDefaultToolbar, resolveToolbarItems } from '../annotations/toolbarRegistry';
import { useRestoreToolbar } from '../annotations/useRestoreToolbar';
import { themeOptions, useShellCommands } from './shellActions';
import type { SettingsCategory } from './shellActions';

const ColorMeaningsEditor = lazy(() => import('../annotations/ColorMeaningsEditor'));

const lampModes = [
  { id: 'off', key: 'ambience.lamp.off' },
  { id: 'follow-scroll', key: 'ambience.lamp.followScroll' },
  { id: 'follow-pointer', key: 'ambience.lamp.followPointer' },
] as const satisfies readonly { id: LampMode; key: MessageKey }[];
const rulerTints = [
  { id: 'neutral', key: 'ambience.ruler.neutral' },
  { id: 'accent', key: 'ambience.ruler.accent' },
  { id: 'amber', key: 'ambience.ruler.amber' },
] as const satisfies readonly { id: RulerPreferences['tint']; key: MessageKey }[];
const warmthSchedules = [
  { id: 'off', key: 'ambience.warmth.off' },
  { id: 'evening', key: 'ambience.warmth.evening' },
  { id: 'always', key: 'ambience.warmth.always' },
] as const satisfies readonly { id: WarmthSchedule; key: MessageKey }[];

const quoteFormats = [
  { id: 'plain', key: 'ambience.paper.quotePlain' },
  { id: 'markdown', key: 'ambience.paper.quoteMarkdown' },
] as const satisfies readonly { id: QuoteFormat; key: MessageKey }[];

const goalKinds = [
  { id: 'off', key: 'goal.off' },
  { id: 'minutes', key: 'goal.minutes' },
  { id: 'pages', key: 'goal.pages' },
] as const satisfies readonly { id: ReadingGoal['kind']; key: MessageKey }[];
const goalDefaults = { minutes: 20, pages: 10 } as const;
const motionOptions = [
  { id: 'system', key: 'ambience.motionSystem' },
  { id: 'reduced', key: 'ambience.motionReduced' },
  { id: 'full', key: 'ambience.motionFull' },
] as const satisfies readonly { id: MotionPreference; key: MessageKey }[];
const chapterCardOptions = [
  { id: 0, key: 'ambience.chapterOff' },
  { id: 1, key: 'ambience.chapterTop' },
  { id: 2, key: 'ambience.chapterNested' },
] as const satisfies readonly { id: AmbiencePreferences['chapterCardDepth']; key: MessageKey }[];
const localeOptions = [
  { id: 'auto', key: 'topbar.langAuto' },
  { id: 'zh-CN', key: 'topbar.langZh' },
  { id: 'en', key: 'topbar.langEn' },
] as const satisfies readonly { id: UiLocaleSetting; key: MessageKey }[];
const darkPaperModes = ['invert', 'dim', 'white'] as const satisfies readonly DarkPaperMode[];
const figureColorModes = ['off', 'images', 'images-and-charts'] as const satisfies readonly KeepFigureColors[];
const bufferBarModes = ['always', 'auto', 'never'] as const;
const eyeRestIntervals = [0, 20, 30, 45] as const satisfies readonly EyeRestInterval[];
const tapZoneModes = [
  { id: 'off', key: 'touch.tapZonesOff' },
  { id: 'screen', key: 'touch.tapZonesScreen' },
  { id: 'page', key: 'touch.tapZonesPage' },
] as const satisfies readonly { id: TapZoneMode; key: MessageKey }[];

/** The Android shell marks the document root; volume-key paging only exists there. */
const inAndroidShell = () => typeof document !== 'undefined' && document.documentElement.classList.contains('lexipdf-android');

export function minutesToTime(minutes: number) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function timeToMinutes(value: string): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : undefined;
}

type DependencyProps = { disabled?: boolean; 'aria-describedby'?: string };

function Dependency({ disabled, hint, children }: {
  disabled: boolean;
  hint: string;
  children: (props: DependencyProps) => ReactNode;
}) {
  const hintId = useId();
  return <>
    {children({ disabled, 'aria-describedby': disabled ? hintId : undefined })}
    <p id={hintId} className="ambience-hint" aria-hidden={!disabled || undefined}>{hint}</p>
  </>;
}

function Segments<T extends string | number>({ label, options, value, disabled, 'aria-describedby': description, onChange }: {
  label: string;
  options: readonly { id: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
} & DependencyProps) {
  const id = useId();
  return <div className="ambience-row" role="group" aria-labelledby={id} aria-describedby={description}
    aria-disabled={disabled || undefined} data-disabled={disabled || undefined}>
    <span id={id}>{label}</span>
    <div className="locale-segments">
      {options.map((option) => <button key={option.id} type="button" disabled={disabled}
        aria-disabled={disabled || undefined} aria-pressed={value === option.id}
        onClick={() => onChange(option.id)}>{option.text}</button>)}
    </div>
  </div>;
}

function Toggle({ pressed, disabled, 'aria-describedby': description, onClick, children }: {
  pressed: boolean; onClick: () => void; children: ReactNode;
} & DependencyProps) {
  return <button type="button" className="ambience-toggle" aria-pressed={pressed} disabled={disabled}
    aria-disabled={disabled || undefined} data-disabled={disabled || undefined} aria-describedby={description} onClick={onClick}>
    <span className="ambience-switch" aria-hidden="true" />{children}
  </button>;
}

function Slider({ label, value, min, max, step, suffix = '%', disabled, 'aria-describedby': description, onChange }: {
  label: string; value: number; min: number; max: number; step: number; suffix?: string;
  onChange: (value: number) => void;
} & DependencyProps) {
  const id = useId();
  return <div className="ambience-slider" aria-disabled={disabled || undefined} data-disabled={disabled || undefined}>
    <label htmlFor={id}>{label}</label>
    <output htmlFor={id}>{value}{suffix}</output>
    <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
      aria-disabled={disabled || undefined} aria-describedby={description}
      onChange={(event) => onChange(Number(event.currentTarget.value))} />
  </div>;
}

function GoalTarget({ goal }: { goal: ReadingGoal }) {
  const { t } = useI18n();
  if (goal.kind === 'off') return null;
  const limits = GOAL_LIMITS[goal.kind];
  return <Slider label={t(goal.kind === 'minutes' ? 'goal.targetMinutes' : 'goal.targetPages')}
    min={limits.min} max={limits.max} step={goal.kind === 'minutes' ? 5 : 1} value={goal.target} suffix=""
    onChange={(target) => setReadingGoal({ ...goal, target })} />;
}

/** Desktop-only UI zoom control backed by Electron's persisted webContents zoomFactor. */
function DesktopZoomControl() {
  const { t } = useI18n();
  const desktop = typeof window === 'undefined' ? undefined : window.lexipdfDesktop;
  const supported = Boolean(desktop?.getZoomFactor && desktop?.setZoomFactor);
  const range = desktop?.zoomRange ?? { min: 0.75, max: 1.5, step: 0.05 };
  const minPct = Math.round(range.min * 100);
  const maxPct = Math.round(range.max * 100);
  const stepPct = Math.max(1, Math.round(range.step * 100));
  const [percent, setPercent] = useState(100);

  useEffect(() => {
    if (!supported || !desktop?.getZoomFactor) return;
    let active = true;
    void desktop.getZoomFactor().then((factor) => {
      if (active && Number.isFinite(factor)) setPercent(Math.round(factor * 100));
    }).catch(() => undefined);
    const unsubscribe = desktop.onZoomChange?.((factor) => {
      if (Number.isFinite(factor)) setPercent(Math.round(factor * 100));
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [desktop, supported]);

  if (!supported || !desktop?.setZoomFactor) return null;

  const applyPercent = (nextPct: number) => {
    const clamped = Math.min(maxPct, Math.max(minPct, Math.round(nextPct)));
    setPercent(clamped);
    void desktop.setZoomFactor?.(clamped / 100);
  };

  return <>
    <Slider label={t('prefs.general.uiScale')} value={percent} min={minPct} max={maxPct} step={stepPct}
      onChange={applyPercent} />
    <div className="desktop-scale-actions" role="group" aria-label={t('prefs.general.uiScale')}>
      <button type="button" className="button secondary" disabled={percent <= minPct}
        aria-label={t('prefs.general.uiScaleDecrease')} onClick={() => applyPercent(percent - stepPct)}>
        <Minus size={14} aria-hidden="true" />
      </button>
      <button type="button" className="button secondary" disabled={percent === 100}
        aria-label={t('prefs.general.uiScaleReset')} onClick={() => applyPercent(100)}>
        100%
      </button>
      <button type="button" className="button secondary" disabled={percent >= maxPct}
        aria-label={t('prefs.general.uiScaleIncrease')} onClick={() => applyPercent(percent + stepPct)}>
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
    <p className="ambience-hint">{t('prefs.general.uiScaleHint')}</p>
  </>;
}

/** Pane titles; the settings dialog is named after the pane it shows (aria-labelledby). */
export const preferencePaneTitles = {
  general: 'settings-general-title', reading: 'settings-reading-title',
  ambience: 'ambience-panel-title', papers: 'settings-papers-title',
} as const;

/**
 * The preference panes of the settings dialog (Phase 16 §2.5.4): General, Reading, Ambience and Papers. They read and
 * write the same stored preferences the old theme menu and "Reading ambience" panel did, so nothing changes in storage.
 */
export function PreferencesContent({ category, onClose }: {
  category: Extract<SettingsCategory, keyof typeof preferencePaneTitles>; onClose: () => void;
}) {
  const { t, localeSetting, setLocale } = useI18n();
  const commands = useShellCommands();
  const { setPreferences } = useReaderActions();
  const restoreToolbar = useRestoreToolbar();
  const { stored, theme, darkPaperMode, keepFigureColors, bufferBar, toolbar, documentOpen } = useReaderSelector(({ state }) => ({
    stored: state.preferences.ambience, theme: state.preferences.theme,
    darkPaperMode: resolveDarkPaperMode(state.preferences), keepFigureColors: state.preferences.keepFigureColors ?? 'images',
    bufferBar: resolveBufferBarMode(state.preferences),
    toolbar: state.preferences.toolbar, documentOpen: Boolean(state.opened && !state.deskOpen),
  }), shallowEqual);
  const ambience = resolveAmbience({ ambience: stored });
  const { lamp, ruler, warmth, focusPreset, peek, rhythm, paper } = ambience;
  const goal = useReadingGoal();
  const change = (patch: Partial<ResolvedAmbience>) => setPreferences({ ambience: { ...ambience, ...patch } });
  const titleId = preferencePaneTitles[category];
  const title = {
    general: t('prefs.category.general'), reading: t('prefs.category.reading'),
    ambience: t('ambience.heading'), papers: t('ambience.groupPaper'),
  }[category];

  return <div className="settings-pane ambience-dialog" data-pane={category}>
    <header className="settings-pane-head">
      <h2 id={titleId}>{title}</h2>
      {category !== 'general' && <p>{t('prefs.reading.scope')}</p>}
    </header>

    {category === 'general' && <>
      <section className="ambience-group">
        <h3>{t('prefs.general.theme')}</h3>
        <div className="theme-cards scroll-area" role="group" aria-label={t('prefs.general.theme')}>
          {themeOptions.map(({ id, key }) => <button key={id} type="button" className="theme-card" aria-pressed={theme === id}
            onClick={(event) => commands ? commands.setTheme(id, event.currentTarget) : setPreferences({ theme: id })}>
            <span className={`theme-card-preview ${id}`} aria-hidden="true"><i /><i /><i /></span>
            <span>{t(key)}{theme === id && <Check aria-hidden="true" />}</span>
          </button>)}
        </div>
        {theme !== 'dark' && <p className="ambience-hint">{t('prefs.reading.paperHint')}</p>}
        <Segments label={t('topbar.interfaceLanguage')} value={localeSetting}
          options={localeOptions.map(({ id, key }) => ({ id, text: t(key) }))} onChange={setLocale} />
        <DesktopZoomControl />
      </section>
      <section className="ambience-group">
        <h3>{t('prefs.general.feel')}</h3>
        <Segments label={t('ambience.motion')} value={ambience.motion}
          options={motionOptions.map(({ id, key }) => ({ id, text: t(key) }))} onChange={(motion) => change({ motion })} />
        <Toggle pressed={ambience.delights} onClick={() => change({ delights: !ambience.delights })}>{t('ambience.delights')}</Toggle>
        <Dependency disabled={!ambience.delights} hint={t('prefs.dep.delights')}>
          {(dependency) => <Segments {...dependency} label={t('ambience.chapterCards')} value={ambience.chapterCardDepth}
            options={chapterCardOptions.map(({ id, key }) => ({ id, text: t(key) }))}
            onChange={(chapterCardDepth) => change({ chapterCardDepth })} />}
        </Dependency>
        <Toggle pressed={ambience.keepAwake} onClick={() => change({ keepAwake: !ambience.keepAwake })}>{t('ambience.keepAwake')}</Toggle>
        <Toggle pressed={ambience.sectionProgress} onClick={() => change({ sectionProgress: !ambience.sectionProgress })}>
          {t('ambience.sectionProgress')}
        </Toggle>
      </section>
    </>}

    {category === 'reading' && <>
      <section className="ambience-group">
        <h3>{t('toolbar.sectionTitle')}</h3>
        <div className="settings-toolbar-actions">
          <button type="button" className="button secondary" disabled={!documentOpen}
            onClick={commands?.openToolbarEditor}>{t('toolbar.customize')}</button>
          {!isDefaultToolbar(resolveToolbarItems(toolbar)) && <button type="button" className="button secondary"
            onClick={() => { onClose(); restoreToolbar(); }}>{t('toolbar.restore')}</button>}
        </div>
      </section>
      <section className="ambience-group">
        <Segments label={t('buffers.bar')} value={bufferBar}
          options={bufferBarModes.map((id) => ({ id, text: t(`buffers.bar.${id}`) }))}
          onChange={(mode) => setPreferences({ bufferBar: mode })} />
      </section>
      {/* Phase 20 · R5: PDF page appearance only exists in Dark, so no empty group shows in the other themes. */}
      {theme === 'dark' && <section className="ambience-group">
        <>
          <Segments label={t('topbar.paperAppearance')} value={darkPaperMode}
            options={darkPaperModes.map((id) => ({ id, text: t(`topbar.darkPaper.${id}`) }))}
            onChange={(id) => setPreferences({ darkPaperMode: id })} />
          <Dependency disabled={darkPaperMode !== 'invert'} hint={t('prefs.dep.nightInvert')}>
            {(dependency) => <Segments {...dependency} label={t('topbar.figureColors')} value={keepFigureColors}
              options={figureColorModes.map((id) => ({ id, text: t(`topbar.figureColors.${id}`) }))}
              onChange={(id) => setPreferences({ keepFigureColors: id })} />}
          </Dependency>
        </>
      </section>}
      <section className="ambience-group">
        <h3>{t('ambience.groupGuides')}</h3>
        <Segments label={t('ambience.lamp.label')} value={lamp.mode}
          options={lampModes.map(({ id, key }) => ({ id, text: t(key) }))}
          onChange={(mode) => {
            rememberLampMode(mode);
            change({ lamp: { ...lamp, mode } });
          }} />
        <p className="ambience-hint">{t('ambience.lamp.hint')}</p>
        <Dependency disabled={lamp.mode === 'off'} hint={t('prefs.dep.lamp')}>
          {(dependency) => <Slider {...dependency} label={t('ambience.lamp.dim')} value={Math.round(lamp.dim * 100)} step={5}
            min={LAMP_DIM_RANGE.min * 100} max={LAMP_DIM_RANGE.max * 100}
            onChange={(dim) => change({ lamp: { ...lamp, dim: dim / 100 } })} />}
        </Dependency>
        <Toggle pressed={ruler.enabled} onClick={() => change({ ruler: { ...ruler, enabled: !ruler.enabled } })}>
          {t('ambience.ruler.label')}
        </Toggle>
        <Dependency disabled={!ruler.enabled} hint={t('prefs.dep.ruler')}>
          {(dependency) => <>
            <Segments {...dependency} label={t('ambience.ruler.lines')} value={ruler.lines}
              options={([1, 2, 3] as const).map((id) => ({ id, text: String(id) }))}
              onChange={(lines) => change({ ruler: { ...ruler, lines } })} />
            <Segments {...dependency} label={t('ambience.ruler.tint')} value={ruler.tint}
              options={rulerTints.map(({ id, key }) => ({ id, text: t(key) }))}
              onChange={(tint) => change({ ruler: { ...ruler, tint } })} />
          </>}
        </Dependency>
      </section>
      <section className="ambience-group">
        <h3>{t('ambience.groupNavigation')}</h3>
        <Toggle pressed={peek.enabled} onClick={() => change({ peek: { ...peek, enabled: !peek.enabled } })}>
          {t('ambience.peek.enabled')}
        </Toggle>
        <p className="ambience-hint">{t('ambience.peek.hint')}</p>
        <Dependency disabled={!peek.enabled} hint={t('prefs.dep.peek')}>
          {(dependency) => <Toggle {...dependency} pressed={peek.enabled && peek.textReferences}
            onClick={() => change({ peek: { ...peek, textReferences: !peek.textReferences } })}>
            {t('ambience.peek.textReferences')}
          </Toggle>}
        </Dependency>
        <Toggle pressed={ambience.marginMap} onClick={() => change({ marginMap: !ambience.marginMap })}>
          {t('ambience.marginMap')}
        </Toggle>
        <p className="ambience-hint">{t('ambience.marginMap.hint')}</p>
      </section>
      <SearchIndexGroup />
    </>}

    {category === 'ambience' && <>
      <section className="ambience-group">
        <h3>{t('ambience.groupEnvironment')}</h3>
        <Segments label={t('ambience.warmth.label')} value={warmth.schedule}
          options={warmthSchedules.map(({ id, key }) => ({ id, text: t(key) }))}
          onChange={(schedule) => change({ warmth: { ...warmth, schedule } })} />
        <Dependency disabled={warmth.schedule === 'off'} hint={t('prefs.dep.warmth')}>
          {(dependency) => <Slider {...dependency} label={t('ambience.warmth.strength')}
            value={Math.round(warmth.strength * 100)} min={0} max={100} step={5}
            onChange={(strength) => change({ warmth: { ...warmth, strength: strength / 100 } })} />}
        </Dependency>
        <Dependency disabled={warmth.schedule !== 'evening'} hint={t('prefs.dep.warmthHours')}>
          {(dependency) => <div className="ambience-times" data-disabled={dependency.disabled || undefined}>
            <label><span>{t('ambience.warmth.start')}</span>
              <input {...dependency} type="time" aria-disabled={dependency.disabled || undefined}
                value={minutesToTime(warmth.startMinutes)} onChange={(event) => {
                  const startMinutes = timeToMinutes(event.currentTarget.value);
                  if (startMinutes !== undefined) change({ warmth: { ...warmth, startMinutes } });
                }} /></label>
            <label><span>{t('ambience.warmth.end')}</span>
              <input {...dependency} type="time" aria-disabled={dependency.disabled || undefined}
                value={minutesToTime(warmth.endMinutes)} onChange={(event) => {
                  const endMinutes = timeToMinutes(event.currentTarget.value);
                  if (endMinutes !== undefined) change({ warmth: { ...warmth, endMinutes } });
                }} /></label>
          </div>}
        </Dependency>
        <p className="ambience-hint">{t('ambience.warmth.hint')}</p>
        <Toggle pressed={ambience.paperTexture} onClick={() => change({ paperTexture: !ambience.paperTexture })}>
          {t('ambience.paperTexture')}
        </Toggle>
      </section>

      <section className="ambience-group">
        <h3>{t('ambience.groupGloss')}</h3>
        <Toggle pressed={ambience.fadingGloss} onClick={() => change({ fadingGloss: !ambience.fadingGloss })}>
          {t('ambience.gloss.fading')}
        </Toggle>
        <p className="ambience-hint">{t('ambience.gloss.hint')}</p>
      </section>

      <section className="ambience-group">
        <h3>{t('ambience.groupRhythm')}</h3>
        <Segments label={t('goal.label')} value={goal.kind}
          options={goalKinds.map(({ id, key }) => ({ id, text: t(key) }))}
          onChange={(kind) => setReadingGoal(kind === 'off' || kind === goal.kind ? { ...goal, kind }
            : { kind, target: goal.kind === 'off' && goal.target >= GOAL_LIMITS[kind].min && goal.target <= GOAL_LIMITS[kind].max
              ? goal.target : goalDefaults[kind] })} />
        <GoalTarget goal={goal} />
        <p className="ambience-hint">{t('goal.hint')}</p>
        <Toggle pressed={rhythm.endCard} onClick={() => change({ rhythm: { ...rhythm, endCard: !rhythm.endCard } })}>
          {t('session.endCardToggle')}
        </Toggle>
        <Segments label={t('eyeRest.label')} value={rhythm.eyeRest}
          options={eyeRestIntervals.map((id) => ({ id, text: id ? t('eyeRest.every', { minutes: id }) : t('eyeRest.off') }))}
          onChange={(eyeRest) => change({ rhythm: { ...rhythm, eyeRest } })} />
        <p className="ambience-hint">{t('eyeRest.hint')}</p>
        <p className="ambience-hint">{t('session.privacyHint')}</p>
      </section>

      <section className="ambience-group">
        <h3>{t('ambience.groupTouch')}</h3>
        <Segments label={t('touch.tapZones')} value={ambience.tapZones}
          options={tapZoneModes.map(({ id, key }) => ({ id, text: t(key) }))}
          onChange={(tapZones) => change({ tapZones })} />
        <p className="ambience-hint">{t('touch.tapZonesHint')}</p>
        <Toggle pressed={ambience.edgeDimmer} onClick={() => change({ edgeDimmer: !ambience.edgeDimmer })}>
          {t('touch.edgeDimmer')}
        </Toggle>
        <p className="ambience-hint">{t('touch.edgeDimmerHint')}</p>
        <Toggle pressed={ambience.haptics} onClick={() => change({ haptics: !ambience.haptics })}>
          {t('touch.haptics')}
        </Toggle>
        {inAndroidShell() && <Segments label={t('touch.volumeKeys')} value={ambience.volumeKeys}
          options={tapZoneModes.map(({ id, key }) => ({ id, text: t(key) }))}
          onChange={(volumeKeys) => change({ volumeKeys })} />}
      </section>

      <section className="ambience-group">
        <h3>{t('ambience.groupFocus')}</h3>
        <Toggle pressed={focusPreset.lamp} onClick={() => change({ focusPreset: { ...focusPreset, lamp: !focusPreset.lamp } })}>
          {t('ambience.focus.lamp')}
        </Toggle>
        <p className="ambience-hint">{t('ambience.focus.hint')}</p>
      </section>
    </>}

    {category === 'papers' && <section className="ambience-group">
      <Toggle pressed={paper.inferOutline} onClick={() => change({ paper: { ...paper, inferOutline: !paper.inferOutline } })}>
        {t('ambience.paper.inferOutline')}
      </Toggle>
      <Toggle pressed={paper.cleanCopy} onClick={() => change({ paper: { ...paper, cleanCopy: !paper.cleanCopy } })}>
        {t('ambience.paper.cleanCopy')}
      </Toggle>
      <Segments label={t('ambience.paper.quoteFormat')} value={paper.quoteFormat}
        options={quoteFormats.map(({ id, key }) => ({ id, text: t(key) }))}
        onChange={(quoteFormat) => change({ paper: { ...paper, quoteFormat } })} />
      <Toggle pressed={paper.columnPaging} onClick={() => change({ paper: { ...paper, columnPaging: !paper.columnPaging } })}>
        {t('ambience.paper.columnPaging')}
      </Toggle>
      <p className="ambience-hint">{t('ambience.paper.hint')}</p>
      <div className="ambience-row">
        <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <PanelRightDashed aria-hidden="true" size={16} /> {t('ambience.paper.marginNotes')}
        </span>
        <div className="outline-glossary-switcher" style={{ padding: 0 }}>
          <TextSwitcher name="margin-mode" ariaLabel={t('ambience.paper.marginNotes')}
            active={paper.marginNotes ?? 'auto'} options={[
              { id: 'auto', label: t('ambience.paper.marginNotesAuto') },
              { id: 'ticks', label: t('ambience.paper.marginNotesTicks') },
              { id: 'off', label: t('ambience.paper.marginNotesOff') },
            ]} setMode={marginNotes => {
              if (marginNotes === 'off') {
                if (paper.marginNotes !== 'off') toggleMarginNotes();
              } else change({ paper: { ...paper, marginNotes } });
            }} />
        </div>
      </div>
      <p className="ambience-hint">{t('ambience.paper.marginNotesHint')}</p>
    </section>}
    {category === 'papers' && <section className="ambience-group">
      <Suspense fallback={null}><ColorMeaningsEditor settings>
        <Toggle pressed={paper.meaningsInPdf !== false} onClick={() => change({ paper: { ...paper, meaningsInPdf: paper.meaningsInPdf === false } })}>
          {t('meanings.pdfSubject')}
        </Toggle>
      </ColorMeaningsEditor></Suspense>
    </section>}
  </div>;
}

function SearchIndexGroup() {
  const { t } = useI18n();
  const history = useOptionalHistoryActions();
  const { setPreferences } = useReaderActions();
  const indexFullText = useReaderSelector(s => s.state.preferences.indexFullText !== false);
  const [progress, setProgress] = useState({ done: 0, bytes: 0, partial: [] as string[] });
  const [spotTextIndexSvg, setArt] = useState('');
  const [busy, setBusy] = useState(false);
  const hint = useId();

  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void import('../ornaments/art/spot-text-index.svg?raw').then(({ default: art }) => {
      if (live) setArt(art);
    }).catch(() => undefined);
    void import('../../core/search/textIndexClient').then(({ fullTextEngine, refreshFullTextProgress }) => {
      if (!live) return;
      const update = () => setProgress(fullTextEngine.progress());
      unsubscribe = fullTextEngine.subscribe(update);
      update();
      return refreshFullTextProgress();
    }).catch(() => undefined);
    return () => { live = false; unsubscribe?.(); };
  }, []);

  async function handleRemove() {
    setBusy(true);
    try {
      const { removeFullTextIndex } = await import('../../core/search/textIndexClient');
      setPreferences({ indexFullText: false });
      await removeFullTextIndex();
      history?.showToast({ key: 'prefs.index.removed' });
    } finally {
      setBusy(false);
    }
  }

  return <section className="ambience-group search-index-group" data-group="search-index">
    <h3>{t('prefs.index.group')}</h3>
    <div className="search-index-art" aria-hidden="true">
      {spotTextIndexSvg && <Ornament svg={spotTextIndexSvg} name="spot-text-index" still />}
    </div>
    <Toggle pressed={indexFullText} disabled={busy} aria-describedby={hint}
      onClick={() => setPreferences({ indexFullText: !indexFullText })}>{t('prefs.index.fullText')}</Toggle>
    <p className="ambience-hint" id={hint}>{t('prefs.index.fullTextHint')}</p>
    <p className="search-index-status">{t(progress.done === 1 ? 'prefs.index.statusOne' : 'prefs.index.status',
      { count: progress.done, size: formatBytes(progress.bytes) })}</p>
    <p className="ambience-hint" aria-hidden={!progress.partial.length || undefined}>
      {t('prefs.index.partial', { count: progress.partial.length })}
    </p>
    <div className="search-index-actions">
      <button type="button" className="button ghost" disabled={busy || (progress.done === 0 && progress.bytes === 0)}
        onClick={handleRemove}>{t('prefs.index.remove')}</button>
    </div>
  </section>;
}
