import type { JSX } from 'react';
import type { LibraryCollection } from '../../types';
import { IndexTabs } from '../layout/controls';

export function CollectionTabs(props: { collections: LibraryCollection[]; counts: Record<string, number>; current: string;
  onSelect(id: string): void; onDropCards(collectionId: string, documentIds: string[]): void }): JSX.Element {
  return <IndexTabs name="collections" ariaLabel="All" tabs={[{ id: 'all', label: 'All' }]} active="all" setTab={props.onSelect} />;
}
