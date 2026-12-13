import { lazy, Suspense, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, FolderOpen } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { platformShortcut } from '../../utils/platformKeys';
import { finishFirstSteps } from './firstStepsState';
import './FirstSteps.css';

const FirstStepsArt = lazy(() => import('../ornaments/FirstStepsArt'));

const steps: { id: string; shortcut?: string }[] = [
  { id: 'open', shortcut: 'Ctrl / ⌘ + O' },
  { id: 'select' },
  { id: 'keep' },
  { id: 'explore', shortcut: 'Ctrl / ⌘ + K' },
];

/**
 * First steps: four short cards on the welcome desk for a new reader. They name the essentials (open, select to
 * understand, keep notes and words, the command palette) and then step aside; everything else is left to discover.
 * Not a modal: the composer above stays usable, and dropping a PDF works at any step.
 */
export default function FirstSteps({ openPicker, play }: { openPicker: () => void; play: boolean }) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const titleId = useId();
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const last = step === steps.length - 1;
  const { id, shortcut } = steps[step];
  const go = (next: number, focusTitle = false) => {
    if (next < 0 || next >= steps.length || next === step) return;
    setDirection(next > step ? 'forward' : 'back');
    setStep(next);
    if (focusTitle) requestAnimationFrame(() => stepTitle.current?.focus({ preventScroll: true }));
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(step + (event.key === 'ArrowRight' ? 1 : -1));
    }
  };
  const label = (index: number) => t(`onboarding.${steps[index].id}.title` as MessageKey);

  return <section className="first-steps" aria-labelledby={titleId} onKeyDown={keys}>
    <div className="section-heading">
      <h2 id={titleId}>{t('onboarding.label')}</h2>
      <button type="button" className="first-steps-skip" onClick={finishFirstSteps}>{t('onboarding.skip')}</button>
    </div>
    <div className="first-steps-card" data-direction={direction}>
      <div className="first-steps-art" key={`art-${step}`} aria-hidden="true">
        <Suspense fallback={null}><FirstStepsArt step={step} play={play} /></Suspense>
      </div>
      <div className="first-steps-copy" key={`copy-${step}`}>
        <p className="first-steps-count">{t('onboarding.stepOf', { step: step + 1, total: steps.length })}</p>
        <h3 ref={stepTitle} tabIndex={-1} aria-live="polite">{label(step)}</h3>
        <p className="first-steps-body">
          {t(`onboarding.${id}.body` as MessageKey, shortcut ? { shortcut: platformShortcut(shortcut) } : undefined)}
        </p>
      </div>
    </div>
    <div className="first-steps-nav">
      <ol className="first-steps-dots">
        {steps.map((entry, index) => <li key={entry.id}>
          <button type="button" aria-label={t('onboarding.step', { step: index + 1, title: label(index) })}
            aria-current={index === step ? 'step' : undefined} onClick={() => go(index, true)} />
        </li>)}
      </ol>
      <div className="first-steps-actions">
        {last && <button type="button" className="chip-button first-steps-done" onClick={finishFirstSteps}>{t('onboarding.done')}</button>}
        {step > 0 && <button type="button" className="chip-button first-steps-back" onClick={() => go(step - 1)}>
          <ArrowLeft aria-hidden="true" /> {t('onboarding.back')}
        </button>}
        <button type="button" className="chip-button accent" key="primary" onClick={last ? () => {
          finishFirstSteps();
          openPicker();
        } : () => go(step + 1)}>
          {last ? <><FolderOpen aria-hidden="true" /> {t('onboarding.finish')}</>
            : <>{t('onboarding.next')} <ArrowRight aria-hidden="true" /></>}
        </button>
      </div>
    </div>
  </section>;
}
