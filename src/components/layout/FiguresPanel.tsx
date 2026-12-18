import type { OpenDocument } from '../../store/readerState';
import type { NormalizedRect } from '../../types';

export default function FiguresPanel(_props: { opened: OpenDocument; goToPage(page: number, rect?: NormalizedRect): void }) {
  return (<div style={{ height: '100%' }} />);
}
