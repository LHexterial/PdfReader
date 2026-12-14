import type { PageTextLayout } from '../../src/core/pdf/paragraphCache';

const body = 'Fig. 2 shows how entropy changes as the sample cools. The FFT reveals a narrow peak near the edge of the band. We compare these estimates with the predictions of Eq. 7 and repeat the measurement after reversing the direction of flow.';

export function longPaper(): PageTextLayout[] {
  return Array.from({ length: 300 }, (_, page) => ({
    paragraphs: Array.from({ length: 10 }, (_, index) => ({
      pageNumber: page + 1, index, text: `Run No. ${page * 10 + index + 1} of the series. ${body}`,
      rect: { x: 0.1, y: 0.05 + index * 0.09, width: 0.8, height: 0.08 },
    })),
  }));
}
