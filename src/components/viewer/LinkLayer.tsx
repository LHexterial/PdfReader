import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { extractPageLinks } from '../../core/pdf/links';
import type { PdfPageLink } from '../../core/pdf/links';
import pageRenderCache from '../../core/pdf/pageRenderCache';
import { useI18n } from '../../i18n';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderActions } from '../../store/useReaderStore';
import { rectStyle } from './overlayPosition';

export const LinkLayer = memo(function LinkLayer({
  doc,
  docInstance,
  pageNumber,
  rotation,
}: {
  doc: PDFDocumentProxy;
  docInstance?: number;
  pageNumber: number;
  rotation: number;
}) {
  const { t } = useI18n();
  const { goToPage } = useReaderActions();
  const { subscribe, getSnapshot } = useAnnotationActions();
  const activeTool = useSyncExternalStore(subscribe, () => getSnapshot().activeTool);
  const [links, setLinks] = useState<PdfPageLink[]>([]);

  useEffect(() => {
    const cached = docInstance === undefined ? undefined : pageRenderCache.getLinks(docInstance, pageNumber);
    if (cached) {
      setLinks(cached);
      return;
    }
    let live = true;
    async function loadLinks() {
      const page = await doc.getPage(pageNumber);
      if (!live) return;
      const result = await extractPageLinks(doc, page);
      if (!live) return;
      if (docInstance !== undefined) pageRenderCache.setLinks(docInstance, pageNumber, result);
      setLinks(result);
    }
    void loadLinks().catch(() => {
      if (live) setLinks([]);
    });
    return () => { live = false; };
  }, [doc, docInstance, pageNumber]);

  if (!links.length) return null;
  const interactive = activeTool === 'select';

  return (
    <div className="link-layer" data-interactive={interactive}>
      {links.map((link) => {
        const box = denormalizeRect(link.rect, rotation);
        if (link.kind === 'internal') {
          const label = t('link.jumpToPage', { page: link.pageNumber });
          return (
            <button
              key={link.id}
              type="button"
              className="pdf-link-hotspot"
              style={rectStyle(box)}
              title={label}
              aria-label={label}
              tabIndex={interactive ? undefined : -1}
              onClick={() => goToPage(link.pageNumber)}
            />
          );
        }
        const label = t('link.openExternal', { url: link.url });
        return (
          <a
            key={link.id}
            className="pdf-link-hotspot"
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            style={rectStyle(box)}
            title={label}
            aria-label={label}
            tabIndex={interactive ? undefined : -1}
          />
        );
      })}
    </div>
  );
});
