import type { FirstPages } from '../../src/core/phase24Contracts';

// Invented front matter. Coordinates in thousandths of page height.
const l = (text: string, top: number, size: number) => ({ text, top: top / 1000, fontSize: size / 1000 });
function paper(template: string, title: string, firstAuthorFamily: string, year: number,
  first: FirstPages['lines'][number], info: FirstPages['info'] = {}, second: typeof first = [], metadata?: Record<string, unknown>) {
  return {
    template, expected: { title, firstAuthorFamily, year }, info,
    lines: second.length ? [first, second] : [first],
    xmp: metadata && { get: (name: string) => metadata[name] },
  };
}

export const papers30 = [
  paper('NeurIPS', 'Sparse Maps for Small Rooms', 'Gray', 2023, [
    l('Sparse Maps for', 98, 23), l('Small Rooms', 125, 23), l('Ana Gray* and Dan Holt†', 186, 15),
    l('North University', 204, 12), l('Abstract', 286, 16), l('In Advances in Neural Processing Systems 2023', 938, 10),
  ], { Title: 'paper.pdf' }),
  paper('ICML', 'Counting Painted Tiles', 'Khan', 2022, [
    l('Counting Painted Tiles', 83, 22), l('Ari Khan¹, Pia Rose²', 135, 14), l('Abstract', 197, 15),
    l('Proceedings of the International Conference on Machine Learning, 2022', 920, 10),
  ], { Title: 'Untitled' }, [l('doi:10.1234/tile.,;)', 74, 11)]),
  paper('ICLR', 'Learning Short Paths', 'Reed', 2021, [
    l('Published as a conference paper at ICLR 2021', 52, 12), l('LEARNING SHORT PATHS', 120, 22),
    l('Leo Reed & Jo Day', 186, 14), l('West Lab', 205, 12),
  ], { Title: 'Draft', Author: 'Anonymous' }, [], {
    'dc:title': 'Learning Short Paths', 'dc:creator': ['Leo Reed', 'Jo Day'], 'xmp:CreateDate': '2021-03-12',
  }),
  paper('ACL', 'Dialects of the Valley', 'Lee', 2019, [
    l('Dialects of the Valley', 80, 21), l('Min Lee · Ben Park', 143, 15), l('min@valley.example', 162, 12),
    l('Proceedings of ACL 2019', 944, 10),
  ], { Title: 'Microsoft Word - final' }),
  paper('EMNLP', 'Reading Across Scripts', 'Wu', 2020, [
    l('Reading Across Scripts', 70, 21), l('Kai Wu‡', 117, 14), l('River Institute', 150, 13),
    l('Tia Jones§', 184, 14), l('Proceedings of EMNLP 2020', 937, 11),
  ], { Title: 'Document22' }),
  paper('CVPR', 'Shadow Fields', 'Hill', 2018, [
    l('Shadow Fields', 90, 24), l('Ali Hill∗, John Beck', 157, 16), l('Abstract', 238, 15),
    l('© 2018 IEEE', 942, 10),
  ], { Title: '/tmp/final' }),
  paper('IEEE journal', 'Folding Antennas', 'Bird', 2017, [
    l('IEEE Transactions on Signals, March 2017', 40, 10), l('Folding Antennas', 96, 28),
    l('Jan Bird, Member, IEEE', 155, 16), l('Abstract—', 211, 12),
  ], { Author: 'Bird, Jan' }),
  paper('IEEE conference', 'Radio Dust', 'Snow', 2016, [
    l('2016 IEEE Conference on Sensors', 32, 11), l('Radio Dust', 88, 28),
    l('A. Snow', 144, 16), l('Sail Inc.', 178, 13),
  ], {}, [l('10.5555/S.219', 941, 10)]),
  paper('ACM', 'Letters in Motion', 'Gale', 2015, [
    l('Letters in Motion', 81, 24), l('JESS GALE, East University', 119, 15), l('© 2015 ACM', 891, 11),
  ], { Author: 'Jess Gale', Title: 'Letters in Motion' }),
  paper('Springer LNCS', 'Labelled Paths', 'Roy', 2014, [
    l('Labelled Paths', 107, 19), l('Kat Roy¹ and Ted Blue²', 157, 14), l('River University', 198, 11),
    l('© Springer 2014', 903, 10),
  ]),
  paper('Elsevier', 'Lakes at Dawn', 'Singh', 2013, [
    l('Journal of Field Studies 2013', 45, 12), l('Lakes at Dawn', 185, 23), l('Sam Singhᵃ, Kay Sunᵇ', 232, 16),
    l('a Forest Institute', 253, 11), l('10.1016/lakes.21', 939, 10),
  ]),
  paper('Nature style', 'Cold Plumes', 'Moss', 2012, [
    l('ARTICLE', 60, 13), l('Cold plumes', 113, 32), l('May Moss¹', 206, 14),
  ], {}, [], { 'dc:title': 'Cold Plumes', 'dc:creator': 'Moss, May', 'xmp:CreateDate': '2012-04-01' }),
  paper('arXiv', 'Cycles in Honeycomb Graphs', 'Bell', 2024, [
    l('Cycles in Honeycomb Graphs', 117, 26), l('Joe Bell', 181, 17), l('Abstract', 273, 13),
    l('arXiv:2403.01234v2 [math.CO]', 380, 19),
  ], { CreationDate: 'D:20250501' }),
  paper('Thesis', 'The Sound of Ice', 'Gill', 2010, [
    l('Hill University', 100, 16), l('The Sound of Ice', 230, 31), l('Al Gill', 352, 18),
    l('A doctoral dissertation', 515, 16),
  ], { CreationDate: 'D:20100601' }),
  paper('学报 A', '城市热岛与风向', '张', 2021, [
    l('气候学报 2021 年', 46, 13), l('城市热岛与风向', 122, 28), l('张明，刘洋', 173, 18), l('海湾大学', 202, 12),
  ]),
  paper('学报 B', '古桥结构分析', '王', 2018, [
    l('工程学报 2018', 56, 15), l('古桥结构分析', 133, 25), l('王雨¹、李清²', 176, 15), l('结构研究所', 208, 12),
  ]),
  paper('学报 C', '盐湖水位监测', '陈', 2023, [
    l('地理学报 第三期', 55, 16), l('盐湖水位监测', 119, 27), l('陈佳；杨宁', 185, 16), l('摘要', 239, 13),
  ], { Author: '陈佳；杨宁', CreationDate: 'D:20231102' }),
  paper('Legacy physics', 'Thin Films', 'Lake', 2004, [
    l('Thin Films', 93, 25), l('Nia Lake', 135, 17), l('arXiv:cond-mat/0405123', 333, 17),
  ]),
  paper('Legacy geometry', 'Ribbon Surfaces', 'Jones', 2006, [
    l('math/0607123', 44, 13), l('Ribbon Surfaces', 152, 22), l('Paul Jones', 206, 14),
  ]),
  paper('Workshop', 'Small Signs', 'Fox', 2025, [
    l('Small Signs', 113, 18), l('Liv Fox¶', 151, 13), l('Workshop on Signs 2025', 928, 11),
  ]),
  paper('Symposium', 'Designing for Rain', 'Green', 1998, [
    l('Symposium on Gardens 1998', 45, 12), l('Designing for Rain', 80, 22), l('Max Green', 124, 14),
  ]),
  paper('Physics letters', 'Reflection at Noon', 'Stone', 2009, [
    l('Physics Letters 2009', 46, 11), l('Reflection at Noon', 132, 22), l('T. Stone', 190, 16),
  ]),
  paper('Short report', 'Paths to Water', 'White', 1982, [
    l('REPORT 12', 63, 13), l('Paths to Water', 153, 23), l('Jill White', 210, 14),
  ], { CreationDate: 'D:198208' }),
  paper('Preprint v3', 'On Quiet Trees', 'Brown', 2011, [
    l('On Quiet Trees', 136, 25), l('Andy Brown', 189, 14), l('arXiv:1103.1234v3', 435, 18),
  ]),
  paper('Editorial', 'New Shores', 'Rose', 2020, [
    l('Journal of Ecology 2019', 56, 13), l('NEW SHORES', 99, 21), l('Editorial board', 154, 15),
  ], {}, [], { 'dc:title': 'New Shores', 'dc:creator': ['Rose, Eva'], 'xmp:CreateDate': '2020-01-01' }),
  paper('Proceedings', 'Sand and Stone', 'Díaz', 2003, [
    l('Sand and Stone', 61, 20), l('Iris Díaz and Tim Hart', 114, 14), l('Proceedings of Geo 2003', 934, 9),
  ]),
  paper('Technical note', 'BERT for Archives', 'Müller', 2022, [
    l('BERT for Archives', 146, 23), l('Eva Müller', 192, 14), l('Copyright 2022', 904, 10),
  ]),
  paper('Dissertation', 'The Ecology of Moss', 'Cole', 1994, [
    l('The Ecology', 200, 27), l('of Moss', 237, 27), l('Mia Cole', 354, 16), l('Master’s thesis', 507, 16),
  ], { CreationDate: 'D:19941010' }),
  paper('Journal supplement', 'Fine Ash', 'King', 1999, [
    l('Journal of Soils, 1999', 37, 10), l('Fine Ash', 89, 24), l('Diana King & Art Webb', 131, 17),
  ], { Author: 'King, Diana; Webb, Art' }),
  paper('Field guide', 'The Northern Shore', 'Lane', 2008, [
    l('The Northern Shore', 166, 29), l('Robin Lane', 258, 16), l('Copyright © 2008', 874, 11),
  ]),
];
