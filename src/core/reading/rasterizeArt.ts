import bookcloth from '../../components/ornaments/art/tile-bookcloth.svg?raw';
import vine from '../../components/ornaments/art/tile-vine-trail.svg?raw';
import corner from '../../components/ornaments/art/corner-bookplate.svg?raw';
import mark from '../../components/ornaments/art/page-mark.svg?raw';
import quote from '../../components/ornaments/art/quote-mark.svg?raw';
import seal from '../../components/ornaments/art/seal-press.svg?raw';
import banner from '../../components/ornaments/art/banner-unfurl.svg?raw';

/** The cloth weave repeats at its 6px master size: at 2–3× its regular threads read as graph paper, not cloth. */
export const CLOTH_REPEAT = 6;
/** The print banner; its paper band spans x 28–132 and its inner rules x 34–126 of the 160 × 40 master. */
export const BANNER = { width: 360, height: 90, labelWidth: 360 * (126 - 34) / 160 - 24, bandCenter: 17 / 40 } as const;

interface ArtColors {
  ornament: string;
  paper: string;
  accent: string;
  line: string;
  motif: string;
  motifStrong: string;
}

/** Keep the final frame, including any fill or stroke sharing a style with motion variables. */
export function prepareSvg(svg: string, colors: ArtColors) {
  return svg.replaceAll('currentColor', colors.ornament)
    .replaceAll('var(--ornament-paper)', colors.paper)
    .replaceAll('var(--ornament-accent)', colors.accent)
    .replaceAll('var(--ornament-shadow)', colors.line)
    .replace(/ class="m-[^"]+"/g, '')
    .replace(/ style="--i[^"]*"/g, (attribute) => {
      const paint = attribute.slice(8, -1).split(';').filter((rule) => !rule.trim().startsWith('--')).join(';').trim();
      return paint ? ` style="${paint}"` : '';
    })
    .replace(/<svg viewBox="0 0 ([\d.]+) ([\d.]+)"/, '$& xmlns="http://www.w3.org/2000/svg" width="$1" height="$2"');
}

export async function loadArt(svg: string, width: number, height: number) {
  let url: string | undefined;
  try {
    // Canvas patterns repeat at the image's intrinsic size.
    const sized = svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${width}" height="${height}"`);
    url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
    const image = new Image(width, height);
    image.src = url;
    await image.decode();
    return image;
  } catch {
    // Keep the summary printable when a browser blocks or cannot decode a drawing.
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export async function sessionArt(colors: ArtColors) {
  const load = (svg: string, width: number, height: number, ornament = colors.ornament) =>
    loadArt(prepareSvg(svg, { ...colors, ornament }), width, height);
  const [clothTile, vineTile, bookplate, pageMark, quoteMark, waxSeal, goalBanner] = await Promise.all([
    load(bookcloth, CLOTH_REPEAT, CLOTH_REPEAT, colors.motif), load(vine, 128, 32, colors.motifStrong),
    load(corner, 56, 56), load(mark, 40, 40), load(quote, 48, 36), load(seal, 96, 96), load(banner, BANNER.width, BANNER.height),
  ]);
  return { clothTile, vineTile, bookplate, pageMark, quoteMark, waxSeal, goalBanner };
}
