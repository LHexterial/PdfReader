import { useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { LAMP_DIM_RANGE, resolveAmbience } from '../../store/readerState';
import { rememberLampMode } from '../../store/ambienceRuntime';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type {
  EyeRestInterval, LampMode, QuoteFormat, ReadingGoal, ResolvedAmbience, RulerPreferences, TapZoneMode, WarmthSchedule,
} from '../../types';
import { GOAL_LIMITS } from '../../core/reading/session';
import { setReadingGoal, useReadingGoal } from '../../store/useReadingSessionStore';
import { IconButton, onDialogBackdropClick } from './controls';
import { useModalDialog } from '../../utils/presence';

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

function Segments<T extends string | number>({ label, options, value, disabled, onChange }: {
  label: string;
  options: readonly { id: T; text: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return <div className="ambience-row" data-disabled={disabled || undefined}>
    <span id={id}>{label}</span>
    <div className="locale-segments" role="group" aria-labelledby={id}>
      {options.map((option) => <button key={option.id} type="button" disabled={disabled}
        aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.text}</button>)}
    </div>
  </div>;
}

function Toggle({ pressed, disabled, onClick, children }: {
  pressed: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return <button type="button" className="ambience-toggle" aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <span className="ambience-switch" aria-hidden="true" />{children}
  </button>;
}

function Slider({ label, value, min, max, step, disabled, onChange }: {
  label: string; value: number; min: number; max: number; step: number; disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return <label className="ambience-slider" data-disabled={disabled || undefined}>
    <span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} disabled={disabled}
      onChange={(event) => onChange(Number(event.currentTarget.value))} />
    <output>{value}%</output>
  </label>;
}

function GoalTarget({ goal }: { goal: ReadingGoal }) {
  const { t } = useI18n();
  if (goal.kind === 'off') return null;
  const limits = GOAL_LIMITS[goal.kind];
  return <label className="ambience-slider">
    <span>{t(goal.kind === 'minutes' ? 'goal.targetMinutes' : 'goal.targetPages')}</span>
    <input type="range" min={limits.min} max={limits.max} step={goal.kind === 'minutes' ? 5 : 1} value={goal.target}
      onChange={(event) => setReadingGoal({ ...goal, target: Number(event.currentTarget.value) })} />
    <output>{goal.target}</output>
  </label>;
}

/** Secondary panel for the Phase 12 focus and atmosphere settings, opened from the theme menu. Loaded on demand. */
export function AmbienceSettingsPanel({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const { setPreferences } = useReaderActions();
  const stored = useReaderSelector(({ state }) => state.preferences.ambience);
  const ambience = resolveAmbience({ ambience: stored });
  const { lamp, ruler, warmth, focusPreset, peek, rhythm, paper } = ambience;
  const goal = useReadingGoal();
  const change = (patch: Partial<ResolvedAmbience>) => setPreferences({ ambience: { ...ambience, ...patch } });
  useModalDialog(dialog);

  return <dialog ref={dialog} className="password-dialog ambience-dialog" aria-labelledby="ambience-panel-title"
    onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="shortcuts-head">
      <span className="panel-icon" aria-hidden="true"><SlidersHorizontal /></span>
      <IconButton label={t('ambience.panelClose')} onClick={onClose} autoFocus><X /></IconButton>
      <h2 id="ambience-panel-title">{t('ambience.heading')}</h2>
    </header>

    <section className="ambience-group">
      <h3>{t('ambience.groupGuides')}</h3>
      <Segments label={t('ambience.lamp.label')} value={lamp.mode}
        options={lampModes.map(({ id, key }) => ({ id, text: t(key) }))}
        onChange={(mode) => {
          rememberLampMode(mode);
          change({ lamp: { ...lamp, mode } });
        }} />
      <Slider label={t('ambience.lamp.dim')} value={Math.round(lamp.dim * 100)} step={5}
        min={LAMP_DIM_RANGE.min * 100} max={LAMP_DIM_RANGE.max * 100}
        onChange={(dim) => change({ lamp: { ...lamp, dim: dim / 100 } })} />
      <p className="ambience-hint">{t('ambience.lamp.hint')}</p>
      <Toggle pressed={ruler.enabled} onClick={() => change({ ruler: { ...ruler, enabled: !ruler.enabled } })}>
        {t('ambience.ruler.label')}
      </Toggle>
      <Segments label={t('ambience.ruler.lines')} value={ruler.lines} disabled={!ruler.enabled}
        options={([1, 2, 3] as const).map((id) => ({ id, text: String(id) }))}
        onChange={(lines) => change({ ruler: { ...ruler, lines } })} />
      <Segments label={t('ambience.ruler.tint')} value={ruler.tint} disabled={!ruler.enabled}
        options={rulerTints.map(({ id, key }) => ({ id, text: t(key) }))}
        onChange={(tint) => change({ ruler: { ...ruler, tint } })} />
    </section>

    <section className="ambience-group">
      <h3>{t('ambience.groupEnvironment')}</h3>
      <Segments label={t('ambience.warmth.label')} value={warmth.schedule}
        options={warmthSchedules.map(({ id, key }) => ({ id, text: t(key) }))}
        onChange={(schedule) => change({ warmth: { ...warmth, schedule } })} />
      <Slider label={t('ambience.warmth.strength')} value={Math.round(warmth.strength * 100)} min={0} max={100} step={5}
        disabled={warmth.schedule === 'off'}
        onChange={(strength) => change({ warmth: { ...warmth, strength: strength / 100 } })} />
      {warmth.schedule === 'evening' && <div className="ambience-times">
        <label><span>{t('ambience.warmth.start')}</span>
          <input type="time" value={minutesToTime(warmth.startMinutes)} onChange={(event) => {
            const startMinutes = timeToMinutes(event.currentTarget.value);
            if (startMinutes !== undefined) change({ warmth: { ...warmth, startMinutes } });
          }} /></label>
        <label><span>{t('ambience.warmth.end')}</span>
          <input type="time" value={minutesToTime(warmth.endMinutes)} onChange={(event) => {
            const endMinutes = timeToMinutes(event.currentTarget.value);
            if (endMinutes !== undefined) change({ warmth: { ...warmth, endMinutes } });
          }} /></label>
      </div>}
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
      <h3>{t('ambience.groupPaper')}</h3>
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
    </section>

    <section className="ambience-group">
      <h3>{t('ambience.groupNavigation')}</h3>
      <Toggle pressed={peek.enabled} onClick={() => change({ peek: { ...peek, enabled: !peek.enabled } })}>
        {t('ambience.peek.enabled')}
      </Toggle>
      <Toggle pressed={peek.enabled && peek.textReferences} disabled={!peek.enabled}
        onClick={() => change({ peek: { ...peek, textReferences: !peek.textReferences } })}>
        {t('ambience.peek.textReferences')}
      </Toggle>
      <p className="ambience-hint">{t('ambience.peek.hint')}</p>
      <Toggle pressed={ambience.marginMap} onClick={() => change({ marginMap: !ambience.marginMap })}>
        {t('ambience.marginMap')}
      </Toggle>
      <p className="ambience-hint">{t('ambience.marginMap.hint')}</p>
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
  </dialog>;
}
