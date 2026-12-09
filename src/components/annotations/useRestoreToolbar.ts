import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useReaderActions } from '../../store/useReaderStore';
import { isDefaultToolbar, resolveToolbarItems } from './toolbarRegistry';

export function useRestoreToolbar() {
  const reader = useReaderActions();
  const history = useOptionalHistoryActions();
  return (announce?: (restored: boolean) => void) => {
    const previous = reader.getReaderState().preferences.toolbar;
    if (isDefaultToolbar(resolveToolbarItems(previous))) return;

    reader.setPreferences({ toolbar: undefined });
    announce?.(true);
    history?.showToast({
      key: 'toolbar.restored',
      action: {
        labelKey: 'history.undoAction',
        onAction: () => {
          reader.setPreferences({ toolbar: previous });
          history.dismissToast();
          announce?.(false);
        },
      },
    });
  };
}
