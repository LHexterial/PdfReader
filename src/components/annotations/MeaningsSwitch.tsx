import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { useI18n } from '../../i18n';

/** The editor, loaded before it is shown so that the open panel changes size once. `show` runs just before the swap. */
export function useMeaningsEditor() {
  const [Editor, setEditor] = useState<ComponentType>();
  return {
    Editor,
    async open(show?: () => void) {
      const { default: Loaded } = await import('./ColorMeaningsEditor');
      show?.();
      setEditor(() => Loaded);
    },
    close: () => setEditor(undefined),
  };
}

/** A colour menu whose *Edit meanings…* row turns the open panel into the editor, in place. */
export function MeaningsSwitch({ icon, children }: {
  /** Only from lazy callers: the toolbar's menu is startup code, and the craft icons load later. */
  icon?: ReactNode;
  children(edit: ReactNode): ReactNode;
}) {
  const { t } = useI18n();
  const { Editor, open } = useMeaningsEditor();
  if (Editor) return <Editor />;
  return children(<button type="button" onClick={({ currentTarget }) => {
    // The row is about to go. Losing focus with it would close the popover.
    void open(() => currentTarget.closest<HTMLElement>('.popover-panel')?.focus({ preventScroll: true }));
  }}>{icon}{t('meanings.edit')}</button>);
}
