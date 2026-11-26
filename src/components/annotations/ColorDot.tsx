import type { ButtonHTMLAttributes } from 'react';
import { annotationColors } from '../../core/pdf/annotationStyles';
import type { AnnotationColor } from '../../types';
import { IconButton } from '../layout/controls';

export function ColorDot({ color, label = annotationColors[color].label, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { color: AnnotationColor; label?: string }) {
  return <IconButton className="annotation-color-button" label={label} data-color={color} {...props}>
    <span className="annotation-color-dot" aria-hidden="true" />
  </IconButton>;
}
