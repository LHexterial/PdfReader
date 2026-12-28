"""Generate a two-page Identity-H sample using Pycairo and JetBrains Maple Mono."""
from pathlib import Path
import cairo
import sys

mixed = '--mixed' in sys.argv
path = sys.stdout.buffer if mixed else Path(__file__).resolve().parents[1] / 'reports/phase27/body/cid-source.pdf'
surface = cairo.PDFSurface(path if mixed else str(path), 480, 360)
surface.set_metadata(cairo.PDFMetadata.CREATE_DATE, '2026-12-27T00:00:00Z')
ctx = cairo.Context(surface)
ctx.select_font_face('JetBrains Maple Mono')

def line(y, text, size=15):
    ctx.set_source_rgb(*((.09, .35, .29) if size < 15 else (.11, .18, .20)))
    ctx.set_font_size(size)
    ctx.move_to(40, y)
    ctx.show_text(text)

def link(target, text):
    ctx.tag_begin(cairo.TAG_LINK, f'rect=[40 290 165 25] page={target}')
    line(307, text, 13)
    ctx.tag_end(cairo.TAG_LINK)
    ctx.show_page()

line(47, '水文调查模拟样本', 10)
line(120, '河流水质监测', 26)
if mixed:
    line(167, '样区')
    ctx.select_font_face('Liberation Serif')
    ctx.show_text('A')
    ctx.select_font_face('JetBrains Maple Mono')
    ctx.show_text('覆盖十二个站点。')
else:
    line(167, '这项调查覆盖')
    # Small deliberate spacing adjustment makes Cairo emit a TJ array.
    ctx.rel_move_to(.6, 0)
    ctx.show_text('十二个站点。')
line(200, '监测人员从三月到九月每月采集一次水样。')
line(233, '每次采样都记录了水温和酸碱度。')
link(2, '查看采样方法')
line(47, '水文调查模拟样本', 10)
line(120, '采样方法', 26)
line(167, '监测人员在每个站点采集两份水样。')
line(200, '水样冷藏保存，当天送至实验室。')
link(1, '返回监测概况')
surface.finish()
