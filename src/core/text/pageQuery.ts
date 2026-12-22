import type { PageQuery, ParsePageQuery } from '../phase28Contracts';

export const parsePageQuery: ParsePageQuery = input => {
  const text = input.trim().normalize('NFKC');
  if (!text) return [];
  const page = /^(?:(?:p\.?|page)\s*(\d+)|(?:第\s*)?(\d+)\s*页|(\d+))$/i.exec(text);
  if (page) {
    const value = page[1] ?? page[2] ?? page[3];
    return [{ kind: 'number', value: Number(value) }, { kind: 'label', value }, { kind: 'section', number: value }];
  }
  if (/^[+-]\d+$/.test(text)) return [{ kind: 'relative', delta: Number(text) }];
  if (/^\d+(?:\.\d+)?%$/.test(text)) return [{ kind: 'percent', value: parseFloat(text) }];
  if (/^(end|last|\$|末页|最后)$/i.test(text)) return [{ kind: 'end' }];
  const object = /^(fig(?:ure)?\.?|图|table|表|eq(?:uation)?\.?|式)\s*([a-z]?\d+(?:\.\d+)*|[ivxlcdm]+)$/i.exec(text);
  if (object) return [{ kind: 'object', object: /^(f|图)/i.test(object[1]) ? 'figure'
    : /^(t|表)/i.test(object[1]) ? 'table' : 'equation', label: object[2] }];
  const equation = /^(?:(?:eq(?:uation)?\.?|式)\s*)?\((\d+(?:\.\d+)*)\)$/i.exec(text);
  if (equation) return [{ kind: 'object', object: 'equation', label: equation[1] }];
  const labelled = /^p\.?\s+([ivxlcdm]+|[a-z]+-?\d+)$/i.exec(text);
  if (labelled) return [{ kind: 'label', value: labelled[1] }];
  const readings: PageQuery[] = [];
  if (/^(?:[ivxlcdm]+|[a-z]+-?\d+)$/i.test(text)) readings.push({ kind: 'label', value: text });
  if (/^(?:§\s*\d+|§?\s*\d+(?:\.\d+)+|§?\s*[ivxlcdm]+)$/i.test(text)) {
    readings.push({ kind: 'section', number: text.replace(/^§\s*/, '') });
  }
  // "mix" and "di" are numerals too, or the start of a heading.
  if (!readings.some(r => r.kind === 'section') || /^[ivxlcdm]+$/i.test(text)) readings.push({ kind: 'text', text });
  return readings;
};
