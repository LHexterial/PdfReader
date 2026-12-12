import { Ornament } from '../ornaments/Ornament';
import spotTorn from '../ornaments/art/spot-torn.svg?raw';
import '../ornaments/ornaments.css';

export default function TornPageArt({ compact }: { compact: boolean }) {
  return <Ornament svg={spotTorn} name="spot-torn" still data-fixed-stroke={compact ? 'true' : undefined} />;
}
