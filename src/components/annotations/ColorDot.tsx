import type { ButtonHTMLAttributes } from 'react';
import { annotationColorLabel, useI18n } from '../../i18n';
import type { AnnotationColor } from '../../types';
import { IconButton } from '../layout/controls';

export function ColorDot({ color, label, decorative, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { color: AnnotationColor; label?: string; decorative?: boolean }) {
  const { locale } = useI18n();
  if (decorative) return <span className="annotation-color-dot" aria-hidden="true" data-color={color} />;
  return <IconButton className="annotation-color-button" label={label ?? annotationColorLabel(locale, color)}
    data-color={color} {...props}>
    <span className="annotation-color-dot" aria-hidden="true" />
  </IconButton>;
}
