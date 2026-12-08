import { useI18n } from '../../i18n';
import { getReadingRhythm, useGoalProgress } from '../../store/useReadingSessionStore';

/** The goal glow plays only right after the goal is reached, not on every remount afterwards. */
const GLOW_WINDOW_MS = 2500;

/**
 * A 1.5px ring around the page number showing today's reading goal. Hidden when no goal is set. Reaching the goal
 * makes it glow once; it then stays solid for the rest of the day.
 */
export function GoalRing() {
  const { t } = useI18n();
  const { goal, progress, ratio, reached, glow } = useGoalProgress();
  if (ratio === undefined) return null;
  const glowAt = getReadingRhythm().goalGlowAt;
  const glowing = reached && glow > 0 && glowAt !== undefined && Date.now() - glowAt < GLOW_WINDOW_MS;
  const done = goal.kind === 'minutes' ? Math.floor(progress.seconds / 60) : progress.pages;
  const label = t(goal.kind === 'minutes' ? 'goal.ringMinutes' : 'goal.ringPages', {
    done: Math.min(done, goal.target), target: goal.target,
  });
  return <>
    <svg className="goal-ring" data-reached={reached || undefined} aria-hidden="true" focusable="false">
      <rect className="goal-ring-track" pathLength={100} />
      <rect className="goal-ring-progress" pathLength={100} style={{ strokeDashoffset: 100 - ratio * 100 }} />
      {glowing && <rect key={glow} className="goal-ring-glow" pathLength={100} />}
    </svg>
    <span className="visually-hidden">{label}</span>
  </>;
}
