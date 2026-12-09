import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { readerStorage } from '../../core/storage/db';
import { useI18n } from '../../i18n';
import { modifierLabel } from '../../utils/platformKeys';
import { IconButton } from './controls';
import { BrandMark } from './TopBar';

export const WHATS_NEW_KEY = 'lexipdf-whats-new';
export const WHATS_NEW_VERSION = '0.7';

function seen() {
  try {
    return window.localStorage.getItem(WHATS_NEW_KEY) === WHATS_NEW_VERSION;
  } catch {
    return true;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(WHATS_NEW_KEY, WHATS_NEW_VERSION);
  } catch {
    // Without storage the card simply won't come back this session.
  }
}

/**
 * "A quieter new look" (details §5.5): one dismissible card on the reading desk after the 0.7 update, for people who
 * already had documents. Never over the page, and never again once dismissed. New installs never see it.
 */
export function WhatsNewCard() {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (seen()) return;
    let live = true;
    void readerStorage.listDocuments().then((documents) => {
      if (!live) return;
      if (documents.length) setShow(true);
      else markSeen();
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!show) return null;
  const dismiss = () => {
    markSeen();
    setShow(false);
  };
  return <aside className="whats-new" aria-labelledby="whats-new-title">
    <BrandMark />
    <div>
      <h2 id="whats-new-title">{t('whatsNew.title')}</h2>
      <p>{t('whatsNew.body', { shortcut: `${modifierLabel()} + K` })}</p>
      <button type="button" className="text-button" onClick={dismiss}>{t('whatsNew.dismiss')}</button>
    </div>
    <IconButton label={t('app.dismissMessage')} onClick={dismiss}><X /></IconButton>
  </aside>;
}
