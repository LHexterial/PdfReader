import { Ornament } from '../ornaments/Ornament';
import lamp from '../ornaments/art/spot-lamp.svg?raw';
import ruler from '../ornaments/art/spot-ruler.svg?raw';
import autoScroll from '../ornaments/art/spot-autoscroll.svg?raw';
import vocabulary from '../ornaments/art/spot-vocabulary.svg?raw';
import focus from '../ornaments/art/spot-focus.svg?raw';
import bookmark from '../ornaments/art/ribbon-drop.svg?raw';
import type { AidId } from './TopBar';
import '../ornaments/ornaments.css';
import './AidPreview.css';

const drawings = {
  lamp: { name: 'spot-lamp', svg: lamp },
  ruler: { name: 'spot-ruler', svg: ruler },
  'auto-scroll': { name: 'spot-autoscroll', svg: autoScroll },
  gloss: { name: 'spot-vocabulary', svg: vocabulary },
  focus: { name: 'spot-focus', svg: focus },
  bookmark: { name: 'ribbon-drop', svg: bookmark },
} satisfies Record<AidId, { name: string; svg: string }>;

export default function AidPreview({ aid, caption }: { aid: AidId; caption: string }) {
  return <div className="m-fade">
    <Ornament {...drawings[aid]} still />
    <span>{caption}</span>
  </div>;
}
