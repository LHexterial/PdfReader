import type { ButtonHTMLAttributes } from 'react';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { useColorMeanings, useColorName } from '../../store/meaningsView';
import type { AnnotationColor } from '../../types';
import { IconButton } from '../layout/controls';

export function ColorDot({ color, label, decorative, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { color: AnnotationColor; label?: string; decorative?: boolean }) {
  const name = useColorName()(color);
  // A named colour's tooltip teaches the name with its key; an unnamed one stays as it was.
  const tip = useColorMeanings()[color] && { 'data-tip': name, 'data-tip-keys': String(annotationColorOptions.indexOf(color) + 1) };
  if (decorative) return <span className="annotation-color-dot" aria-hidden="true" data-color={color} />;
  return <IconButton className="annotation-color-button" label={label ?? name} data-color={color} {...tip} {...props}>
    <span className="annotation-color-dot" aria-hidden="true" />
  </IconButton>;
}
