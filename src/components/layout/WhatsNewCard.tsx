import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { readerStorage } from '../../core/storage/db';
import { useLibraryRoute } from '../../store/libraryView';
import { useI18n } from '../../i18n';
import { IconButton } from './controls';
import { BrandMark } from './TopBar';
import keyBorder from '../ornaments/art/key-border.svg?raw';
import { Ornament } from '../ornaments/Ornament';

export const WHATS_NEW_KEY = 'lexipdf-whats-new';
export const WHATS_NEW_VERSION = '0.14';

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
 * One dismissible card on the reading desk after an update (details §5.5), for people who already had documents.
 * Never over the page, and never again once dismissed. New installs never see it. Since 0.9 (Phase 18 O9) a key
 * border draws itself along the top edge as the card arrives.
 */
export function WhatsNewCard() {
  const { t } = useI18n();
  const library = useLibraryRoute();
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
  if (!show || library.open) return null;
  const dismiss = () => {
    markSeen();
    setShow(false);
  };
  return <aside className="whats-new" aria-labelledby="whats-new-title">
    <Ornament svg={keyBorder} name="key-border" className="whats-new-border" />
    <BrandMark />
    <div>
      <h2 id="whats-new-title">{t('whatsNew.title')}</h2>
      <p>{t('whatsNew.body')}</p>
      <button type="button" className="text-button" onClick={dismiss}>{t('whatsNew.dismiss')}</button>
    </div>
    <IconButton className="hit" label={t('app.dismissMessage')} onClick={dismiss}><X /></IconButton>
  </aside>;
}
