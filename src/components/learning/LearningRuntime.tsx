import type { ComponentType } from 'react';
import { lazy } from 'react';

const VocabularyRuntime = lazy<ComponentType>(() => import('./VocabularyRuntime').catch(() => ({ default: () => null })));
const GlossaryRuntime = lazy<ComponentType>(() => import('./GlossaryRuntime').catch(() => ({ default: () => null })));

export default function LearningRuntime() {
  return <><VocabularyRuntime /><GlossaryRuntime /></>;
}
