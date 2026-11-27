import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import type { AreaVisionResult, VisionTaskMode } from '../../types';
import { IconButton } from '../layout/controls';
import { StudyResponse, StudyResultActions } from './StudyResult';

const modes = ['auto', 'formula', 'ocr-chart'] satisfies VisionTaskMode[];

export function AreaVisionCard({ result }: { result: AreaVisionResult }) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const annotations = useAnnotationActions();
  const { id, documentId, pageNumber, rect, mode, annotationId, imageDataUrl, content, latex, error, pending } = result;
  const issue = error === 'configuration' ? 'phase7.configureVision' : error === 'crop' ? 'phase7.cropFailed'
    : error === 'stopped' ? 'phase7.stopped' : 'phase7.visionFailed';

  return <section className="area-vision-card" aria-labelledby="area-vision-title">
    <header className="study-section-head">
      <h3 id="area-vision-title">{t('phase7.visionHeading', { page: pageNumber })}</h3>
      <IconButton label={t('phase7.clearVision')} onClick={store.clearVision}><X /></IconButton>
    </header>
    {imageDataUrl && <img src={imageDataUrl} alt={t('phase7.cropAlt')} />}
    <div className="study-chips" role="group" aria-label={t('phase7.visionModes')}>
      {modes.map((option) => <button type="button" className="study-chip" key={option} aria-pressed={mode === option}
        onClick={() => { if (mode !== option) void store.setVisionMode(option); }}>{t(`phase7.vision.${option}`)}</button>)}
    </div>
    {content && <StudyResponse content={content} />}
    {pending && <div className="translation-progress">
      <p className="translation-pending" role="status">{t(imageDataUrl ? 'phase7.recognizing' : 'phase7.cropping')}</p>
      <button className="button secondary" type="button" onClick={store.stop}>{t('phase7.stop')}</button>
    </div>}
    {error && <div className="translation-progress">
      <p className="translation-feedback" role="status">{t(issue)}</p>
      <button className="button secondary" type="button" onClick={() => {
        if (error === 'configuration') store.openSettings();
        else void store.setVisionMode(mode);
      }}>{t(error === 'configuration' ? 'topbar.translationSettings' : 'phase7.retry')}</button>
    </div>}
    {!pending && content && <StudyResultActions key={id} content={content} latex={latex} copyLabel="phase7.copyFull"
      saveLabel="phase7.saveAreaNote" save={error ? undefined : async () => {
        if (annotationId) return annotations.appendComment(annotationId, documentId, content);
        return Boolean(await annotations.create({
          documentId, pageNumber, kind: 'area', color: annotations.getSnapshot().activeColor,
          rects: [rect], quote: '', comment: content,
        }));
      }} />}
  </section>;
}
