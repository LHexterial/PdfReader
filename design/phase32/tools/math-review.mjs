// Offline benchmark diagnostics for a validated plate. No effect on rendering,
// permission decisions or the automatic correction budget.
import { compile } from '../reference/expr.mjs';

export function mathWarnings(plate, explanation = '') {
  const warnings = [];
  if (plate?.type === 'function')
    checkPowerScale(plate, (path, why) => warnings.push(path + ': ' + why), explanation);
  return warnings;
}

// Only infer this model from explicit labels or a single figure's explanation.
// Compare against both tails of the normal distribution across the actual
// domain. Equal groups have standard error sqrt(2/n) or 2/sqrt(total N).
const normalCdf = compile('(1+erf(x/sqrt(2)))/2');
function checkPowerScale(plate, bad, explanation) {
  const { title, x, y, params, curves } = plate;
  const labels = [title, plate.caption, x.label, y.label].join(' ');
  const description = (labels + ' ' + explanation).replace(/[−–‑‐]/g, '-').replace(/\\alpha/g, 'α');
  const perGroup = /per (?:group|arm)|每组/i.test(labels);
  const total = /total (?:sample size|N)\b|总样本量/i.test(labels);
  const normalApproximation = /\bt[- ]?test/i.test(description) && /approximation|近似/i.test(description)
    && curves.some(c => /\berf\(/.test(c.expr) && /1\.9[56]/.test(c.expr));
  if (perGroup === total || (total && !/two[- ]sample|two groups|两组|双样本/i.test(description)) || !/\bpower\b|功效|检验效能/i.test(description)
    || !/two[- ]sided|two[- ]tailed|双侧|双尾/i.test(description) || (!normalApproximation && !/\bz[- ]?test|z\s*检验/i.test(description))
    || /one[- ]sample|\bpaired\b|unequal|单样本|配对|不等组/i.test(description)
    || !/(?:(?:alpha|α)\s*[=:：]|significance level|显著性水平)\s*(?:0?\.050*|5%)(?!\d)/i.test(description)
    || params.length !== 1 || params[0].id !== 'd' || !/effect|效应|Cohen/i.test(params[0].label)
    || y.max !== 1 || y.min !== 0) return;
  const candidates = curves.filter(c => /power|功效/i.test(c.label) && /\bd\b/.test(c.expr));
  const index = curves.length === 1 ? 0 : curves.indexOf(candidates.length === 1 ? candidates[0] : candidates.find(c => c.main));
  if (index < 0) return;
  if (/(?:curve|threshold)\s+(?:moves?|shifts?)\s+(?:to the )?right\s+as\s+(?:the )?(?:effect size|d)\s+(?:grows|increases)/i.test(explanation)
    || /(?:效应量|效应大小)增大.{0,12}曲线.{0,4}右移/.test(explanation))
    bad('explanation', 'larger positive effects reach a fixed power at smaller sample sizes, so the threshold moves left');
  const evaluate = compile(curves[index].expr, ['d']);
  const p = params[0];
  for (const d of new Set([p.value, p.min, p.max])) {
    // Probe near 80% power when the crossing is in range, and away from it.
    const crossing = Math.ceil((perGroup ? 2 : 4) * ((1.959964 + 0.841621) / d) ** 2);
    for (const n of [crossing, Math.max(1, Math.ceil(x.min)), Math.round((x.min + x.max) / 2), Math.floor(x.max)]) {
      if (n < x.min || n > x.max || n < 1 || !Number.isFinite(n)) continue;
      const shift = Math.abs(d) * Math.sqrt(n / (perGroup ? 2 : 4));
      const expected = normalCdf(shift - 1.959964) + normalCdf(-shift - 1.959964);
      const actual = evaluate(n, { d });
      if (!Number.isFinite(actual) || Math.abs(actual - expected) > 0.01) {
        bad('curves.' + index + '.expr', 'expected about ' + expected.toFixed(3) + ' power at d=' + d + ', n=' + n +
          (perGroup ? ' per group' : ' total') + ', got ' + actual.toFixed(3) +
          '. Include both tails. For equal groups use d*sqrt(x/2) when x is per group, d*sqrt(x)/2 when x is total');
        return;
      }
    }
  }
}
