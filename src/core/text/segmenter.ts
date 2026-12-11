import { Segmenter } from '@formatjs/intl-segmenter';

export const TextSegmenter = typeof Intl.Segmenter === 'function' ? Intl.Segmenter : Segmenter;
