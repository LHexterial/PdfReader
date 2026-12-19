import { expect, it } from 'vitest';
import { referenceLinks, scholarQuery } from '../src/core/pdf/referenceLinks';
import { sanitizeExternalUrl } from '../src/core/pdf/links';

it.each([
  ['[12] F. Li, “Learned trees and graphs,” IEEE.', 'Learned trees and graphs'],
  ['A. Smith. 2018. On paper planes. ACM.', 'On paper planes'],
  ['Lee (1998a). Surface learning tasks. Journal.', 'Surface learning tasks'],
  ['[2] A. Author2 and B. Writer. A study of topic 2. In Proceedings.', 'A study of topic 2'],
  ['M. Green: Slow rep- resentation. LNCS.', 'Slow representation'],
  ['12. Woods, M., "Bounded attention spans." Elsevier.', 'Bounded attention spans'],
  ['Adams, R. et al. Neural maps of sound. Nature 14, 23 (1989). doi:10.1234/example', 'Adams, R. et al. Neural maps of sound. Nature 14, 23 (1989).'],
  ['Qin. Attention over text. arXiv:2301.12345', 'Attention over text'],
  ['王明．面向软件工程的机器学习方法研究[J]. 软件学报.', '面向软件工程的机器学习方法研究'],
  ['张三. 基于人工智能的软件缺陷检测方法[EB/OL].', '基于人工智能的软件缺陷检测方法'],
  ['(Smith, 2020) Smith. Attention: a new perspective. Proc.', 'Attention: a new perspective'],
  ['Cooper. What makes us human? Proc.', 'What makes us human?'],
  ['J. A. H. White and T. R. Black. Running with graphs. Vol. 4.', 'Running with graphs'],
  ['[1] No.', undefined],
])('extracts or falls back for %s', (entry, expected) => expect(scholarQuery(entry!)).toBe(expected));

it('encodes the query and produces only sanitized links', () => {
  const links = referenceLinks('Li. Trees & #graphs “图”? arXiv:2301.12345v2 doi:10.1234/example.,;)');
  expect(links.doi).toBe('https://doi.org/10.1234/example');
  expect(links.arxiv).toBe('https://arxiv.org/abs/2301.12345v2');
  expect(new URL(links.scholar!.url).searchParams.get('q')).toBe('Trees & #graphs “图”?');
  for (const url of [links.doi, links.arxiv, links.scholar!.url]) expect(sanitizeExternalUrl(url)).toBe(url);
});

it('cuts fallback at a word boundary', () => {
  expect(scholarQuery('In ' + 'words '.repeat(70))).toBe(('In ' + 'words '.repeat(33)).trim());
});
