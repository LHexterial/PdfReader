import { Ornament } from '../ornaments/Ornament';
import splitOpen from '../ornaments/art/split-open.svg?raw';
import '../ornaments/ornaments.css';
import './SplitOpening.css';

export default function SplitOpening() {
  return <Ornament svg={splitOpen} name="split-open" />;
}
