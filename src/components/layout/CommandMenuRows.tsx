import { useLayoutEffect, useRef } from 'react';
import type { ComponentType, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { get, menuCommands, runCommand } from '../../core/commands/catalogue';
import type { CommandName } from '../../core/commands/types';
import { useI18n } from '../../i18n';
import { usePassing } from '../../store/passView';
import { usePlaceholders } from '../../store/placeholdersView';
import { shallowEqual, useReaderSelector } from '../../store/useReaderStore';
import { Placeholder } from '../icons/craft';
import { openLayoutsFloat, useLayoutsMenu } from './layoutsMenu';
import { commandIcons } from './commandIcons';
import type { ShellAction } from './shellActions';

const placeholderCommands: readonly CommandName[] = ['drop_placeholder', 'go_to_placeholder', 'lift_placeholder', 'clear_placeholders'];

/**
 * Phase 28 · the More menu's registry rows, loaded with the menu (brief §4.3): the Second pass row at the end of
 * Reading aids, and the Placeholders submenu with its own row in the More menu. A row shows only once its command
 * is in `menuCommands` (stubs render nothing); rows that need a placeholder are greyed until one exists.
 */
export default function CommandMenuRows(props: Parameters<typeof Rows>[0]
  | { kind: 'trigger'; trigger: (Icon: typeof Placeholder) => ReactNode }) {
  if (props.kind !== 'trigger') return <Rows {...props} />;
  return placeholderCommands.some((name) => menuCommands.has(name)) ? props.trigger(Placeholder) : null;
}

function Rows({ kind, Row, describedBy, focus, run, onKeyDown, onPreview }: {
  kind: 'second-pass' | 'placeholders' | 'windows';
  /** TopBar's `ActionRow`, passed in: importing TopBar here would split the entry. */
  Row: ComponentType<{ action: ShellAction }>;
  /** The Reading aids submenu id: each aid row is described by its preview caption. */
  describedBy?: string;
  focus?: boolean;
  run: (action: ShellAction, event: MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onPreview?: () => void;
}) {
  const { locale, t } = useI18n();
  const { documentId, numPages, paneId } = useReaderSelector(({ state }) => ({
    documentId: state.opened?.docMeta.id ?? '', numPages: state.opened?.docMeta.numPages, paneId: state.activeWindowId ?? undefined,
  }), shallowEqual);
  const placeholders = usePlaceholders(documentId, numPages);
  const passing = usePassing(paneId);
  const first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focus) first.current?.focus();
  }, [focus]);

  const none = !placeholders.length;
  type MenuRow = ShellAction & { command: CommandName };
  const row = (name: CommandName, label: string, args: unknown, extra: Partial<ShellAction> = {}): MenuRow => {
    const descriptor = get(name)!;
    return {
      command: name, id: name, group: 'reading', label, Icon: commandIcons[descriptor.icon!], shortcut: descriptor.shortcut,
      needsDocument: true, run: () => void runCommand(name, args, { documentId, paneId, locale }), ...extra,
    };
  };
  const layouts = useLayoutsMenu(kind === 'windows');
  const actions = kind === 'windows' ? [
    row('save_layout', t('layouts.save'), undefined, { group: 'windows', keys: 'Control+Alt+S Meta+Alt+S' }),
    ...layouts.slice(0, 6).map(layout => row('open_layout', layout.name, layout.id, {
      group: 'windows', id: 'open_layout:' + layout.id,
    })),
    ...(layouts.length > 6 ? [row('list_layouts', t('layouts.all'), undefined, { id: 'all-layouts', group: 'windows', run: openLayoutsFloat })] : []),
    row('list_layouts', t('layouts.manage'), undefined, { group: 'windows', id: 'manage-layouts', run: openLayoutsFloat }),
  ] : kind === 'second-pass'
    ? [row('start_second_pass', t('pass.start'), { toggle: true },
      { id: 'second-pass', keys: 'Shift+H', stateKind: 'toggle', pressed: passing })]
    : [
      row('drop_placeholder', t('placeholder.drop'), undefined, { keys: 'M' }),
      ...(none
        ? [row('go_to_placeholder', t('placeholder.next'), 'next', { keys: "'", disabled: true })]
        : placeholders.map(({ slot }) => row('go_to_placeholder', t('placeholder.goTo', { n: slot }), slot,
          { id: `go_to_placeholder:${slot}`, shortcut: undefined }))),
      row('lift_placeholder', t('placeholder.lift'), 'nearest', { disabled: none }),
      row('clear_placeholders', t('placeholder.clear'), undefined, { disabled: none }),
    ];

  return actions.filter(({ command }) => menuCommands.has(command)).map((action, index) => {
    const description = describedBy && `${describedBy}-${action.id}`;
    // A toggle is a switch, as Skim and Notes in the margin are in the same submenu.
    const toggle = action.stateKind === 'toggle';
    return <button key={action.id} ref={index ? undefined : first} type="button" disabled={action.disabled}
      role={toggle ? 'switch' : undefined} aria-checked={toggle ? action.pressed : undefined}
      aria-label={action.label} aria-keyshortcuts={action.keys} aria-describedby={description || undefined}
      data-tip-detail={action.disabled ? t('placeholder.none') : undefined}
      onPointerEnter={onPreview} onFocus={onPreview} onKeyDown={onKeyDown} onClick={(event) => run(action, event)}>
      <Row action={action} />
      {description && <span id={description} className="visually-hidden">{t('aids.preview.secondPass')}</span>}
    </button>;
  });
}

