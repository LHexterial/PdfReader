"""Rebuild the two synthetic source PDFs. Requires ReportLab and local TrueType fonts."""
from pathlib import Path
from argparse import ArgumentParser
from reportlab import rl_config
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor

parser = ArgumentParser()
parser.add_argument('--english', default='/usr/share/fonts/liberation/LiberationSerif-Regular.ttf')
parser.add_argument('--chinese', default='/usr/share/fonts/TTF/JetBrains-Maple-Mono-NF-XX-XX/JetBrainsMapleMono-Regular.ttf')
args = parser.parse_args()
out = Path(__file__).resolve().parents[1] / 'reports/phase27/body'
out.mkdir(exist_ok=True, parents=True)
rl_config.useA85 = False
for lang, path in [('en', args.english), ('zh', args.chinese)]:
    zh = lang == 'zh'
    pdfmetrics.registerFont(TTFont(lang, path))
    c = Canvas(str(out / (lang + '-source.pdf')), pagesize=(480, 360), invariant=True, pageCompression=1)
    c.setTitle('Field notes / ' + lang.upper())
    c.setAuthor('LexiPDF')
    def line(y, text, size=15, color='#1C3037'):
        c.setFillColor(HexColor(color))
        c.setFont(lang, size)
        c.drawString(40, y, text)
    green = '#126553'
    for page in [1, 2]:
        c.bookmarkPage(str(page))
        line(313, '水文调查   /   模拟样本                                 0'+str(page) if zh else
             'FIELD NOTES     /     SYNTHETIC SAMPLE                                      0'+str(page), 10, green)
        c.setStrokeColor(HexColor('#94B9AC'))
        c.line(40, 298, 440, 298)
        if page == 1:
            line(240, '河流水质监测' if zh else 'River water quality', 26)
            line(193, '这项调查覆盖十二个站点。' if zh else 'The survey included twelve sites.')
            line(160, '监测人员从三月到九月每月采集一次水样。' if zh else 'Teams collected water samples monthly from March to September.')
            line(127, '每次采样都记录了水温和酸碱度。' if zh else 'They recorded temperature and pH at each visit.')
            line(53, '查看采样方法  /  02' if zh else 'Sampling methods   /   02', 13, green)
        else:
            line(240, '采样方法' if zh else 'Sampling methods', 26)
            line(193, '监测人员在每个站点采集两份水样。' if zh else 'Teams collected two samples at each site.')
            line(160, '水样冷藏保存，当天送至实验室。' if zh else 'Samples were chilled and delivered to the lab the same day.')
            line(53, '返回监测概况  /  01' if zh else 'Back to overview   /   01', 13, green)
        c.linkRect('', str(3-page), (40, 45, 205, 70), thickness=0)
        c.showPage()
    c.save()
