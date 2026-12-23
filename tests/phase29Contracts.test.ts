import { expect, expectTypeOf, it } from 'vitest';
import type { TabSessionV2 } from '../src/core/phase28Contracts';
import type { CardColors, DeskLayoutsSync, LinksRequest, MergeDeskLayouts, OpenBeside, TabSessionWindows,
  ValidateLayoutNode } from '../src/core/phase29Contracts';
import { validateLayoutNode } from '../src/core/layouts/serialize';
import { mergeDeskLayouts } from '../src/core/storage/deskLayoutsStorage';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { LibraryCardModel, WorkspaceBackupV1 } from '../src/types';
import { catalogue } from '../src/core/commands/catalogue';

it('shares the same contracts across reader, worker, storage and backup', () => {
  expectTypeOf<ReaderStoreValue['openBeside']>().toEqualTypeOf<OpenBeside>();
  expectTypeOf<LibraryCardModel['colors']>().toEqualTypeOf<CardColors>();
  expectTypeOf<TabSessionV2['windows']>().toEqualTypeOf<TabSessionWindows | undefined>();
  expectTypeOf<WorkspaceBackupV1['data']['deskLayouts']>().toEqualTypeOf<DeskLayoutsSync | undefined>();
  expectTypeOf<LinksRequest['kind']>().toEqualTypeOf<'extract' | 'records' | 'match'>();
  expectTypeOf(mergeDeskLayouts).toEqualTypeOf<MergeDeskLayouts>();
  expectTypeOf(validateLayoutNode).toEqualTypeOf<ValidateLayoutNode>();
});

it('keeps read, write, session and navigation commands distinct', () => {
  const groups = {
    read: ['identify_paper', 'related_on_desk', 'list_layouts', 'list_collections', 'reading_activity'],
    write: ['save_layout', 'assign_collection'],
    navigate: ['open_beside', 'open_layout'],
    session: ['open_reading_calendar', 'show_shelf', 'show_connections'],
  };
  for (const [effect, names] of Object.entries(groups)) {
    for (const name of names) expect(catalogue.find(entry => entry.name === name)?.effect, name).toBe(effect);
  }
});
