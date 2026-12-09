import { describe, expect, it } from 'vitest';
import type { CopyLine } from '../src/core/text/cleanCopy';
import { cleanCopiedText, linesFromText, looksLikeMath } from '../src/core/text/cleanCopy';
import { formatQuote, pdfDateYear, shortAuthor } from '../src/core/text/quote';
import { exportAnnotationsMarkdown } from '../src/core/storage/exporters';
import { annotateCopyLines } from '../src/utils/copyLines';
import type { PageTextLayout } from '../src/core/pdf/paragraphCache';
import type { AnnotationRecord } from '../src/types';

const PITCH = 0.016;

/** A column of lines on one page, one pitch apart, starting at `top`. */
function column(texts: string[], { page = 1, top = 0.2, left = 0.1, height = 0.011, paragraphs }: {
  page?: number; top?: number; left?: number; height?: number; paragraphs?: number[];
} = {}): CopyLine[] {
  return texts.map((text, index) => ({
    text, page, top: top + index * PITCH, left, height, paragraph: paragraphs?.[index],
  }));
}

const text = (lines: CopyLine[]) => cleanCopiedText(lines).text;

describe('Phase 15 clean copy', () => {
  it('joins hard line breaks within a paragraph', () => {
    expect(text(column(['Transformers process', 'whole sequences at', 'once.']))).toBe('Transformers process whole sequences at once.');
  });

  it('rejoins words the typesetter broke and keeps real compounds', () => {
    expect(text(column(['a new algo-', 'rithm for state-of-the-', 'art and high-', 'level parsing']))).toBe(
      'a new algorithm for state-of-the-art and high-level parsing',
    );
    expect(text(column(['an in-', 'dependent test']))).toBe('an independent test');
    expect(text(column(['soft­', 'hyphen']))).toBe('softhyphen');
  });

  it('replaces ligatures and tidies spaces', () => {
    expect(text(column(['the ﬁrst   eﬀect']))).toBe('the first effect');
  });

  it('adds no space between CJK lines', () => {
    expect(text(column(['深度学习模型在许多', '任务上取得了进展。']))).toBe('深度学习模型在许多任务上取得了进展。');
    expect(text(column(['使用 Transformer', 'model 进行实验']))).toBe('使用 Transformer model 进行实验');
  });

  it('takes paragraph boundaries from the cached layout when it has them', () => {
    const lines = column(['First paragraph ends', 'here.', 'Second starts', 'and ends.'], { paragraphs: [0, 0, 1, 1] });
    const result = cleanCopiedText(lines);
    expect(result.text).toBe('First paragraph ends here.\n\nSecond starts and ends.');
    expect(result.html).toBe('<p>First paragraph ends here.</p><p>Second starts and ends.</p>');
  });

  it('falls back to spacing and indents without a layout', () => {
    const spaced = [...column(['One line', 'ends here.']), ...column(['Next block', 'follows.'], { top: 0.2 + PITCH * 3 })];
    expect(text(spaced)).toBe('One line ends here.\n\nNext block follows.');
    const indented = [...column(['Ends a sentence.']), ...column(['Indented start', 'of the next.'], { top: 0.2 + PITCH, left: 0.12 })];
    indented[2].left = 0.1;
    expect(text(indented)).toBe('Ends a sentence.\n\nIndented start of the next.');
    // A wrapped line that starts flush left is not a new paragraph, even after a full stop.
    expect(text(column(['It ended.', 'More follows', 'here.']))).toBe('It ended. More follows here.');
  });

  it('carries a sentence across columns and pages, and starts anew after a full stop', () => {
    const across = [...column(['The model', 'is'], { left: 0.1, top: 0.8 }), ...column(['trained end to end.'], { left: 0.55, top: 0.1 })];
    expect(text(across)).toBe('The model is trained end to end.');
    const ended = [...column(['It converged.'], { top: 0.8 }), ...column(['Results follow.'], { page: 2, top: 0.1 })];
    expect(text(ended)).toBe('It converged.\n\nResults follow.');
  });

  it('drops running heads, footers and page numbers from selections across pages', () => {
    const lines = [
      ...column(['the last line of page one'], { top: 0.85 }),
      ...column(['12'], { top: 0.95 }),
      ...column(['Attention Is All You Need'], { page: 2, top: 0.03 }),
      ...column(['continues on page two.'], { page: 2, top: 0.1 }),
    ];
    // The running head is only recognised when it repeats; here it appears once, so only the page number goes.
    expect(text(lines)).toBe('the last line of page one Attention Is All You Need continues on page two.');
    lines[2].noise = true;
    expect(text(lines)).toBe('the last line of page one continues on page two.');
    const repeated = [
      ...column(['Preprint · 3'], { top: 0.03 }), ...column(['body one'], { top: 0.5 }),
      ...column(['Preprint · 4'], { page: 2, top: 0.03 }), ...column(['body two'], { page: 2, top: 0.5 }),
    ];
    expect(text(repeated)).toBe('body one body two');
    // A single page keeps whatever the reader selected.
    expect(text(column(['7'], { top: 0.95 }))).toBe('7');
  });

  it('keeps display math as its own lines', () => {
    expect(looksLikeMath('L = −∑ y_i log p_i')).toBe(true);
    expect(looksLikeMath('where the loss is minimised')).toBe(false);
    const result = cleanCopiedText(column(['We minimise', 'L = −∑ y_i log p_i', 'a + b ≤ c', 'over all samples.']));
    expect(result.text).toBe('We minimise\n\nL = −∑ y_i log p_i\na + b ≤ c\n\nover all samples.');
    expect(result.html).toContain('<pre>L = −∑ y_i log p_i\na + b ≤ c</pre>');
    const flagged = column(['x', 'y']);
    flagged[0].math = false;
    flagged[1].math = false;
    expect(text(flagged)).toBe('x y');
  });

  it('escapes HTML', () => {
    expect(cleanCopiedText(column(['a < b & "c"'])).html).toBe('<p>a &lt; b &amp; &quot;c&quot;</p>');
  });

  it('reads plain text with line and paragraph breaks', () => {
    expect(text(linesFromText('one algo-\nrithm\n\nnext para'))).toBe('one algorithm\n\nnext para');
  });
});

describe('Phase 15 copy as quote', () => {
  it('reads author, year and labels', () => {
    expect(pdfDateYear('D:20240115093000Z')).toBe('2024');
    expect(pdfDateYear('2019-05-01')).toBe('2019');
    expect(pdfDateYear('garbage')).toBeUndefined();
    expect(shortAuthor('Ada Lovelace', 'en')).toBe('Ada Lovelace');
    expect(shortAuthor('Ada Lovelace; Alan Turing', 'en')).toBe('Ada Lovelace and Alan Turing');
    expect(shortAuthor('A. Vaswani, N. Shazeer, N. Parmar', 'en')).toBe('A. Vaswani et al.');
    expect(shortAuthor('张三；李四；王五', 'zh-CN')).toBe('张三 等');
    expect(shortAuthor('  ', 'en')).toBeUndefined();
  });

  it('formats plain quotes per locale', () => {
    const source = { author: 'Vaswani et al.', year: '2017', title: 'Attention', page: 'xii' };
    expect(formatQuote('Attention is all you need.', source, 'plain', 'en'))
      .toBe('"Attention is all you need." (Vaswani et al., 2017, p. xii)');
    expect(formatQuote('注意力就是一切。', source, 'plain', 'zh-CN'))
      .toBe('“注意力就是一切。”（Vaswani et al., 2017, p. xii）');
    expect(formatQuote('Text.', { title: 'Paper', page: '7' }, 'plain', 'en')).toBe('"Text." (Paper, p. 7)');
  });

  it('formats Markdown quotes with a credit line', () => {
    expect(formatQuote('One.\n\nTwo.', { author: 'Ada', title: 'Notes', page: 'S3' }, 'markdown', 'en'))
      .toBe('> One.\n>\n> Two.\n>\n> — Ada, *Notes*, p. S3');
    expect(formatQuote('One.', { title: 'Notes', page: '4' }, 'markdown', 'en')).toBe('> One.\n>\n> — *Notes*, p. 4');
  });

  it('formats Markdown blockquotes with mixed line endings', () => {
    expect(formatQuote('One.\r\n\r\nTwo.\rThree.\nFour.', { page: '7' }, 'markdown', 'en'))
      .toBe('> One.\n>\n> Two.\n> Three.\n> Four.\n>\n> — p. 7');
  });

  it('exports note excerpts as clean copy pastes them', () => {
    const note = {
      id: 'n', documentId: 'd', pageNumber: 2, kind: 'highlight', color: 'amber', rects: [], comment: '',
      quote: 'an algo-\nrithm ﬁts', createdAt: 1, updatedAt: 1,
    } as unknown as AnnotationRecord;
    expect(exportAnnotationsMarkdown('Doc', [note])).toContain('> an algorithm fits');
  });
});

it.each([
  ['algo‐', 'rithm', 'algorithm'], ['2020‑', '2024', '2020-2024'], ['COVID-', '19', 'COVID-19'],
  ['3-', 'dimensional', '3-dimensional'], ['Self-', 'Attention', 'Self-Attention'],
  ['state-of-the-', 'Art', 'state-of-the-Art'], ['non-', 'Euclidean', 'non-Euclidean'],
  ['k-', 'means', 'k-means'], ['n-', 'gram', 'n-gram'], ['F-', 'measure', 'F-measure'],
  ['TRANS-', 'FORMERS', 'TRANS-FORMERS'], ['他说“', 'Attention”', '他说“Attention”'],
  ['中文', '”—实验', '中文”—实验'], ['“𠀀', '𠀁”', '“𠀀𠀁”'],
  ['算法（', 'Transformer', '算法（Transformer'], ['Transformer', '），见下文', 'Transformer），见下文'],
])('joins "%s" to "%s" as "%s"', (first, second, expected) => {
  expect(text(column([first, second]))).toBe(expected);
});

it('drops a running header repeated on adjacent cached pages and keeps mid-page numeric content', () => {
  const first = column(['See equation', '(1)', '42', 'x'], { top: 0.81 });
  const second = [
    ...column(['Preprint · 2'], { page: 2, top: 0.03 }),
    ...column(['below.'], { page: 2, top: 0.1 }),
  ];
  const layouts = new Map<number, PageTextLayout>([
    [1, { paragraphs: [], visualLines: [...column(['Preprint · 1'], { top: 0.03 }), ...first].map(visual) }],
    [2, { paragraphs: [], visualLines: second.map(visual) }],
  ]);
  function visual(line: CopyLine) {
    return {
      text: line.text, rect: { x: line.left, y: line.top, width: 0.4, height: line.height },
      noise: /^(?:\(1\)|42|x)$/.test(line.text), mathLike: false, baseline: line.top + line.height, fontHeight: line.height,
    };
  }
  const annotated = annotateCopyLines([...first, ...second], (page) => layouts.get(page));
  expect(annotated.find(({ page, top }) => page === 2 && top === 0.03)?.noise).toBe(true);
  expect(text(annotated)).toBe('See equation (1) 42 x below.');
  first[1].noise = first[2].noise = first[3].noise = true;
  expect(text([...first, ...second])).toContain('(1) 42 x');
});

it('resets indentation after following text into the right column and separates a centered title', () => {
  const lines = [
    ...column(['The claim is'], { top: 0.85 }),
    ...column(['proved below.', 'Here the proof continues.', 'And ends.'], { top: 0.1, left: 0.54, paragraphs: [0, 0, 0] }),
    ...column(['An indented paragraph'], { top: 0.1 + 3 * PITCH, left: 0.57 }),
  ];
  expect(text(lines)).toBe('The claim is proved below. Here the proof continues. And ends.\n\nAn indented paragraph');
  expect(text([
    ...column(['Centered Title'], { top: 0.2, left: 0.4, height: 0.019, paragraphs: [0] }),
    ...column(['The body starts here.', 'Continuing on the next line.'], { top: 0.25, paragraphs: [1, 1] }),
  ])).toBe('Centered Title\n\nThe body starts here. Continuing on the next line.');
  expect(text([...column(['Unplaced'], { height: 0 }), ...column(['text'])])).toBe('Unplaced text');
});

it.each([
  ['Smith, John A.', 'en', 'Smith, John A.'],
  ['Smith, John and Doe, Jane', 'en', 'Smith, John and Doe, Jane'],
  ['Smith, John, and Doe, Jane', 'en', 'Smith, John and Doe, Jane'],
  ['张三, 李四, 王五', 'zh-CN', '张三 等'],
  ['Vaswani, Shazeer, Parmar', 'en', 'Vaswani et al.'],
  ['Vaswani, Shazeer & Parmar', 'en', 'Vaswani et al.'],
  ['JOHN SMITH AND JANE DOE', 'en', 'JOHN SMITH and JANE DOE'],
  ['John Smith, Jane Doe', 'en', 'John Smith and Jane Doe'],
  ['John Smith, Jane Doe, and Bob Lee', 'en', 'John Smith et al.'],
  ['John Smith, Jane Doe & Bob Lee', 'en', 'John Smith et al.'],
])('formats the author credit for %s', (author, locale, expected) => {
  expect(shortAuthor(author, locale)).toBe(expected);
});

it('escapes Markdown title markup and collapses line breaks in titles and export labels', () => {
  expect(formatQuote('Text.', { title: '  A_*\n\n Study  ', page: '2' }, 'markdown', 'en'))
    .toBe('> Text.\n>\n> — *A\\_\\* Study*, p. 2');
  expect(exportAnnotationsMarkdown('One\n\nTwo', [])).toContain('# Notes for One Two');
});
