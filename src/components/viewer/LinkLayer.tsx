import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { extractPageLinks } from '../../core/pdf/links';
import type { PdfPageLink } from '../../core/pdf/links';
import { useI18n } from '../../i18n';
import { useAnnotationStore } from '../../store/useAnnotationStore';
import { useReaderStore } from '../../store/useReaderStore';
import { rectStyle } from './overlayPosition';

export function LinkLayer({
  doc,
  pageNumber,
  rotation,
}: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  rotation: number;
}) {
  const { t } = useI18n();
  const { goToPage } = useReaderStore();
  const { activeTool } = useAnnotationStore();
  const [links, setLinks] = useState<PdfPageLink[]>([]);

  useEffect(() => {
    let live = true;
    void doc.getPage(pageNumber).then((page) => extractPageLinks(doc, page)).then((result) => {
      if (live) setLinks(result);
    }).catch(() => {
      if (live) setLinks([]);
    });
    return () => { live = false; };
  }, [doc, pageNumber]);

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
}
