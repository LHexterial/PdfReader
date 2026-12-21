import { Ornament } from '../ornaments/Ornament';
import marginBracket from '../ornaments/art/margin-bracket.svg?raw';
import pilcrow from '../ornaments/art/pilcrow.svg?raw';
import lamp from '../ornaments/art/spot-lamp.svg?raw';
import ruler from '../ornaments/art/spot-ruler.svg?raw';
import autoScroll from '../ornaments/art/spot-autoscroll.svg?raw';
import vocabulary from '../ornaments/art/spot-vocabulary.svg?raw';
import focus from '../ornaments/art/spot-focus.svg?raw';
import bookmark from '../ornaments/art/ribbon-drop.svg?raw';
import type { PreviewAidId } from './TopBar';
import '../ornaments/ornaments.css';
import './AidPreview.css';

const drawings = {
  'margin-notes': { name: 'margin-bracket', svg: marginBracket },
  skim: { name: 'pilcrow', svg: pilcrow },
  lamp: { name: 'spot-lamp', svg: lamp },
  ruler: { name: 'spot-ruler', svg: ruler },
  'auto-scroll': { name: 'spot-autoscroll', svg: autoScroll },
  gloss: { name: 'spot-vocabulary', svg: vocabulary },
  focus: { name: 'spot-focus', svg: focus },
  bookmark: { name: 'ribbon-drop', svg: bookmark },
  // Phase 28 · the pencil bracket stands in until WP9 brings the second pass drawing.
  'second-pass': { name: 'margin-bracket', svg: marginBracket },
} satisfies Record<PreviewAidId, { name: string; svg: string }>;

export default function AidPreview({ aid, caption }: { aid: PreviewAidId; caption: string }) {
  // Portrait marks keep their native proportions inside the existing 132 × 99 plate.
  const width = aid === 'margin-notes' || aid === 'second-pass' ? 12 : aid === 'skim' ? 16 : undefined;
  return <div className="m-fade">
    <Ornament {...drawings[aid]} still style={width ? { width, alignSelf: 'center' } : undefined} />
    <span>{caption}</span>
  </div>;
}
