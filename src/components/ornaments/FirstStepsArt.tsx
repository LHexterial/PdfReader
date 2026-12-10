import sheetDraw from './art/sheet-draw.svg?raw';
import spotParallel from './art/spot-parallel.svg?raw';
import spotVocabulary from './art/spot-vocabulary.svg?raw';
import { Ornament } from './Ornament';
import { platformShortcut } from '../../utils/platformKeys';
import './ornaments.css';

/**
 * The drawing beside each first step, reusing the house spot art (style guide §9.1) so onboarding looks like the rest
 * of the desk. Its own lazy chunk: readers who already finished the steps never download it.
 */
export default function FirstStepsArt({ step, play }: { step: number; play: boolean }) {
  if (step === 0) return <Ornament svg={sheetDraw} name="sheet-draw" still={!play} />;
  if (step === 1) return <Ornament svg={spotParallel} name="spot-parallel" still />;
  if (step === 2) return <Ornament svg={spotVocabulary} name="spot-vocabulary" still />;
  // The last step is about one shortcut: draw it as keycaps on the desk (keycaps are L2 sheets, §6.2).
  return <span className="first-steps-keys" aria-hidden="true">
    {platformShortcut('Ctrl / ⌘ + K').split(/\s*\+\s*/).map((key) => <kbd key={key}>{key}</kbd>)}
  </span>;
}
