import { lazy, Suspense, useEffect, useEffectEvent, useState } from 'react';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';

const DeskLayoutDialog = lazy(() => import('./DeskLayoutDialog'));

/** Runs `open_layout` and `save_layout` (`core/commands/layouts.ts`), which need the reader store. */
export function LayoutsHost() {
  const reader = useReaderActions();
  const history = useOptionalHistoryActions();
  const [saving, setSaving] = useState<{ name?: string }>();
  const open = useEffectEvent(async (id: string) => {
    // The panes' entrance (motion spec Y1) needs its stylesheet first.
    const [{ openLayout }] = await Promise.all([import('../../core/layouts/deskLayouts'), import('./layouts.css')]);
    await openLayout(id, reader, history);
  });
  useEffect(() => {
    const onOpen = (event: Event) => {
      void open((event as CustomEvent<string>).detail).catch(() => history?.showToast({ key: 'app.storageUnavailable' }));
    };
    const onSave = (event: Event) => setSaving((event as CustomEvent<{ args?: { name?: string } }>).detail.args ?? {});
    window.addEventListener('lexipdf:open-layout', onOpen);
    window.addEventListener('lexipdf:save-layout', onSave);
    return () => {
      window.removeEventListener('lexipdf:open-layout', onOpen);
      window.removeEventListener('lexipdf:save-layout', onSave);
    };
  }, [history]);
  return saving && <Suspense fallback={null}>
    <DeskLayoutDialog name={saving.name} onClose={() => setSaving(undefined)} />
  </Suspense>;
}
