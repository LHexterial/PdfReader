import type {
  AnnotationRecord, BookmarkRecord, GlossaryTerm, LibraryCollection, OutlineItem,
  PdfDocumentMeta, ReadingSession, VocabEntry,
} from '../../src/types';
import { termId } from '../../src/core/glossary/glossaryPrompt';

export const libraryNow = Date.UTC(2026, 11, 15, 12);
const day = 86_400_000;
const titles = [
  'Label smoothing and calibration', '注意力机制与长文本检索', 'The geometry of embeddings',
  '机器学习基础', 'Sparse attention for vision', '语言模型的校准误差', 'Optimizing inference', '阅读灯与视觉感知',
];
const sections = [
  'Abstract', 'Introduction', '相关工作', 'Model architecture', '注意力机制', 'Training data', 'Label smoothing',
  '实验设计', 'Calibration metrics', 'Baseline systems', 'Error analysis', '消融实验', 'Implementation',
  'Evaluation', 'Long sequences', '检索结果', 'Discussion', 'Limitations', 'Conclusions', 'Appendix',
];
const quotes = [
  'Label smoothing improves calibration.', 'We smoothed the target distribution.',
  'Attention is sparse in deeper layers.', '校准误差随样本量变化。', '注意力机制提升检索效果。',
  'Calibration depends on the training set.', 'We compare label and feature smoothing.',
  'Long sequences require more memory.', '机器学习模型需要验证。', 'The model predicts a distribution.',
];
const comments = ['Check the baseline', '复核校准误差', 'Try label smoothing', 'Compare attention heads', '重点阅读'];
const modifiers = ('adaptive adversarial approximate attention automatic average baseline Bayesian binary causal ' +
  'conditional continuous contrastive convolutional deep dense discrete distributed dynamic empirical ' +
  'exact feature global gradient hidden hierarchical hybrid incremental joint kernel ' +
  'label language latent linear local masked maximum mean neural normalized ' +
  'parallel probabilistic random recurrent semantic sparse spatial statistical temporal visual').split(' ');
const nouns = ('activation alignment analysis approximation architecture attention augmentation average accuracy adaptation ' +
  'boundary calibration classifier clustering coefficient comparison component computation constraint context ' +
  'correlation data decoding decomposition detection dimension distance distribution embedding encoder ' +
  'equation error estimate evaluation example experiment expansion extraction factor feature ' +
  'filter function generation gradient graph hypothesis image index inference input ' +
  'kernel layer learning likelihood loss mapping matrix measure memory method ' +
  'metric model network noise normalization objective optimization output parameter pattern ' +
  'prediction probability projection ranking recognition regression regularization representation retrieval sampling ' +
  'score search selection sequence similarity smoothing solution space structure system ' +
  'task training transformation translation uncertainty update validation value vector weight').split(' ');

export function createLibrary200(now = libraryNow) {
  let seed = 23003;
  function draw(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 4294967296);
  }
  const rects = () => [{ x: 0.12, y: draw(85) / 100, width: 0.58, height: 0.025 }];
  const collections: Record<string, LibraryCollection> = {};
  ['Methods', '精读', 'Experiments', 'Survey papers', 'Teaching'].forEach((name, order) => {
    const id = 'c_' + String(order + 1).padStart(10, '0');
    collections[id] = { id, name, order, createdAt: now - 200 * day, updatedAt: now - 120 * day };
  });
  const ids = Object.keys(collections);
  function term(i: number): GlossaryTerm {
    const expansion = modifiers[Math.floor(i / 10)] + ' ' + nouns[i % 10];
    const term = i === 0 ? 'LLM' : 'T' + i;
    return { id: termId(term), term, expansion: i ? expansion : 'Large Language Model', source: 'reader',
      ...(i < 200 ? { firstPage: 2, firstTop: 0.3 } : {}) };
  }
  const deskGlossary = Array.from({ length: 100 }, (_, i) => term(i + 200));
  const documents: PdfDocumentMeta[] = [];
  const cachedIds: string[] = [];
  const annotations: AnnotationRecord[] = [];
  const vocab: VocabEntry[] = [];
  const bookmarks: BookmarkRecord[] = [];
  const sessions: ReadingSession[] = [];
  for (let i = 0; i < 200; i++) {
    const id = 'doc-' + i, name = titles[i % titles.length] + ' · ' + (i + 1);
    const lastOpenedAt = now - (i * 11 + draw(10)) * 3_600_000;
    const numPages = 24 + draw(200), finished = i % 7 === 0;
    const page = () => 1 + draw(numPages);
    const items: OutlineItem[] = sections.map((title, j) => ({
      id: 'section-' + j, title, items: [], source: 'inferred', top: 0.12,
      pageNumber: 1 + Math.floor(j * numPages / sections.length),
    }));
    documents.push({
      id, name, numPages, lastOpenedAt, lastPage: finished ? numPages : page(), size: 100000 + draw(4000000),
      addedAt: lastOpenedAt - (10 + draw(70)) * day, pinned: i % 23 === 0,
      collections: i % 6 ? [ids[i % ids.length]] : [], finishedAt: finished ? lastOpenedAt : undefined,
      inferredOutline: { algorithm: 2, items }, glossary: { algorithm: 1, items: [term(i)] },
    });
    if (i % 5 !== 4) cachedIds.push(id);
    for (let j = 0; j < 50; j++) {
      const createdAt = lastOpenedAt - draw(day);
      annotations.push({
        id: 'a' + annotations.length, documentId: id, pageNumber: page(), color: j % 2 ? 'amber' : 'mint',
        rects: rects(), kind: j % 9 ? 'highlight' : 'note', quote: j % 9 ? quotes[draw(quotes.length)] : '',
        comment: j % 3 ? '' : comments[draw(comments.length)], createdAt, updatedAt: createdAt,
      });
    }
    for (let j = 0; j < 25; j++) {
      const k = vocab.length, word = modifiers[k % 50].toLowerCase() + ' ' + nouns[Math.floor(k / 50)];
      const sentence = 'We evaluate ' + word + ' on this dataset.';
      const createdAt = lastOpenedAt - draw(day);
      vocab.push({
        id: 'v' + k, word, normalized: word, summaryZh: ['技术术语', '模型概念', '实验方法'][k % 3],
        createdAt, updatedAt: createdAt, contexts: [{
          id: 'main', sentence, wordStart: sentence.indexOf(word), wordLength: word.length, documentId: id,
          documentName: name, pageNumber: page(), rects: rects(), addedAt: createdAt, source: 'saved', primary: true,
        }],
        review: { state: 'review', stability: 10 + draw(120), difficulty: 5, reps: 4, lapses: 0, step: 0,
          due: now + (draw(60) - 30) * day },
      });
    }
    for (let j = 0; j < 4; j++) {
      const section = items[j * 5 + draw(5)];
      bookmarks.push({ id: 'b' + bookmarks.length, title: section.title, documentId: id,
        pageNumber: section.pageNumber!, createdAt: lastOpenedAt, updatedAt: lastOpenedAt });
    }
    for (let j = 0; j < 3; j++) {
      const endedAt = lastOpenedAt - j * day, activeSeconds = 180 + draw(2400);
      sessions.push({ id: 's' + sessions.length, documentId: id, documentName: name, endedAt,
        startedAt: endedAt - activeSeconds * 1000, activeSeconds, pagesVisited: 2 + draw(12),
        finishedDocument: finished && !j, annotationsCreated: 2 + draw(10),
        wordsSaved: vocab.slice(-5).map(v => v.normalized) });
    }
  }
  return { documents, cachedIds, annotations, vocab, deskGlossary, bookmarks, sessions, collections };
}
