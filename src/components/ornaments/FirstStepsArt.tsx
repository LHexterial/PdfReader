import onboardRead from './art/onboard-read.svg?raw';
import onboardLearn from './art/onboard-learn.svg?raw';
import onboardAnnotate from './art/onboard-annotate.svg?raw';
import { Ornament } from './Ornament';
import { platformShortcut } from '../../utils/platformKeys';
import './ornaments.css';

const scenes = [
  { svg: onboardRead, name: 'onboard-read' },
  { svg: onboardLearn, name: 'onboard-learn' },
  { svg: onboardAnnotate, name: 'onboard-annotate' },
];

/** The onboarding scenes share a fixed line weight and load only when First steps opens. */
export default function FirstStepsArt({ step }: { step: number; play: boolean }) {
  const scene = scenes[step];
  if (scene) return <Ornament {...scene} still data-fixed-stroke="" />;

  // The last step is about one shortcut: draw it as keycaps on the desk (keycaps are L2 sheets, §6.2).
  return <span className="first-steps-keys" aria-hidden="true">
    {platformShortcut('Ctrl / ⌘ + K').split(/\s*\+\s*/).map((key) => <kbd key={key}>{key}</kbd>)}
  </span>;
}
