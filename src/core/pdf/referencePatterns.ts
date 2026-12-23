export const REFERENCES_HEADING = /^\s*(?:[\dIVX]+\.?\s+)?(References|Bibliography|Works Cited|Literature Cited|参考文献)\s*[:：]?\s*$/i;
export const END_REFERENCES_HEADING = /^\s*(?:(?:\d+(?:\.\d+)*|[IVXL]+)\.?\s+)?(?:(?:Appendix|Appendices|Supplementary|Acknowledg(?:e)?ments?)\b|附录|致谢)/i;
export const BRACKET_ENTRY = /^\s*\[(\d{1,4})\]/;
export const DOTTED_ENTRY = /^\s*(\d{1,4})\.\s+\S/;

export function hasBibliographyHeading(text: string) {
  return text.split(/\r?\n/).some(line => REFERENCES_HEADING.test(line));
}
