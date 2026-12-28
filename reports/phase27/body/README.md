# Phase 27-C · PDF 正文替换实验

2026-12-27 · Linux · [验收范围](../../../plans/26-27-architecture.md#27-c-pdf-body-text-editing-feasibility-validation)

**结论**　四个受控样本均能在原有字体和行宽内替换独立短句。已生成新副本，未在阅读器内开放通用编辑。样本中的调查数据为虚构内容。

| 样本 | 原句 | 替换结果 |
| --- | --- | --- |
| 英文 | [The survey included twelve sites.](en-source.pdf) | [The survey included nine sites.](en-revised.pdf) |
| 中文 · 单字节 | [这项调查覆盖十二个站点。](zh-source.pdf) | [这项调查覆盖九个站点。](zh-revised.pdf) |
| 中文 · Identity-H | [这项调查覆盖十二个站点。](cid-source.pdf) | [这项调查覆盖九个站点。](cid-revised.pdf) |
| 中英混排 · 三个内容流 | [样区A覆盖十二个站点。](mixed-source.pdf) | [样区A覆盖九个站点。](mixed-revised.pdf) |

## 第三轮 · 混排与副本下载

运行 `npm run dev`，在终端显示的本地地址后加上 `/scripts/phase27-body.html`。选择混排样本，试着将“十二”替换为“三”。[开发预览页](../../../scripts/phase27-body.html)仅加载四份内置合成文件，不接受外部文档。[桌面预览](preview.png)和 [360 px 窄屏预览](narrow.png)均来自 Linux 无头 Electron。

混排样本用两种字体绘制同一句话。解析器按顺序读取三个内容流，沿用前一段的绘制状态。替换“十二”时只改写第三个流，前两个流的压缩数据逐字节相同。当前最多解析 16 个独立内容流，解压后合计不超过 256 KiB。混排路径最多识别四种字体，只允许改动同一流内可唯一定位的一段横排 CID 文字。若改动跨流、跨字体或涉及重复引用和跨页共享的流，则拒绝导出。

[后台线程](../../../src/experiments/bodyLabWorker.ts)核对原件哈希，生成副本后用 PDF.js 重新打开，检查两页文字、链接及替换区外的像素。[页面](../../../src/experiments/bodyLab.ts)在输入变化时立即撤销上次导出结果。缺字时副本预览清空，快速改回有效文字后可重新导出。

[下载测试](../../../scripts/phase27-body-smoke.cjs)在独立临时目录中逐一点击四个样本的导出按钮，落盘文件的 SHA-256 均与独立复核生成的副本一致。测试使用浏览器下载接口并指定保存路径，未操作系统原生保存对话框。正文专项测试 31 项通过。全量测试 266 个文件通过，3,744 项通过，2 项跳过。

## 第二轮 · 中文字体与分段绘制

[Cairo 样本](../../../scripts/phase27-cid-sample.py)由 Pycairo 1.29.2 和 Cairo 1.18.6 生成。它把目标句放在一个 TJ 数组的两个字符串里，在“覆盖”后增加 0.6 pt 间距。原句中“十二”改成“九”后，这个间距仍为 0.6 pt。另有测试把同一句拆成相邻 Tj 和 TJ，验证读回时只有完整新句。

[CID 处理模块](../../../src/core/pdf/bodyCid.ts)在第二轮限定为单字体、横排、双字节 Identity-H、CIDFontType2 和直接映射的嵌入 TrueType 子集。它解析 ToUnicode 中的 bfchar 和线性 bfrange，以及 W 中的数组和等宽区间。只复用目标页上出现过的字形。它从字体内部读取字形数量、位置与包围框，拒绝空字形、越过声明宽度的字形及超出当前行高限制的字形。

只有可定位到未变前缀或后缀的窄间距才会保留。字距落在改写区内部、字符挤压、换栏、旋转、基线重叠、带链接标记的文字、非直接字形映射或字体损坏均会回退到建议。本轮没有开放混排、多栏编辑或自由重排。实验脚本直接从 Node 导入 TypeScript 模块，因此项目在 noEmit 配置下允许显式 .ts 导入。

## 怎么验证

- [实验模块](../../../src/core/pdf/bodyRevision.ts)只解析允许的单列绘制指令。第一轮用嵌入 TrueType 字体的 ToUnicode 反查单字节编码，要求每个新字都已在该页同一字体出现。用 Widths 累加字宽。替换完整的 Tj 操作数后，重写同一间接对象并另存。全程没有遮盖、叠字、改字号或重新排版。
- [自动化测试](../../../tests/phase27BodyRevision.test.ts)对前三份样本核对了解压后恰有一行发生变化，导出文件的所有流中都没有旧绘制语句。PDF.js 重新打开后，项目搜索引擎对新句各命中一次，旧句零次，提取文字中也只含新句。两页的链接矩形保持一致，目标页分别为第 2 页和第 1 页。未模拟操作系统剪贴板。
- [独立复核脚本](../../../scripts/phase27-body-check.mjs)用 Poppler 26.12.0 提取全文，逐字比较预期替换结果。在 144 和 288 DPI 下比较两页的 RGB 像素。按左上角原点计，第一页允许变化的区域为 x ∈ [38, 262)、y ∈ [147, 174) pt。原输入内存及磁盘文件的 SHA-256 均保持不变。[原件和副本哈希、变化边界及计数](verification.json)随附。
- 另检查了前三份副本的逐页渲染，中文无方框或明显错字。测试覆盖缺字、超宽、空白及多行输入、局部匹配、重复句、不同左边距、同行重叠、图像指令、共享内容流、签名和加密标记。签名和加密为结构模拟，未验证实际签名或解密文件。

| 语言 | 144 DPI 变化像素 | 288 DPI 变化像素 | 第一页区域外变化 | 第二页变化 |
| --- | ---: | ---: | ---: | ---: |
| 英文 | 1,547 | 4,837 | 0 | 0 |
| 中文 · 单字节 | 2,242 | 7,393 | 0 | 0 |
| 中文 · Identity-H | 2,354 | 7,962 | 0 | 0 |
| 中英混排 · 三个内容流 | 2,354 | 7,962 | 0 | 0 |

## 引擎选择与边界

- 选用项目已有的 [pdf-lib](https://github.com/Hopding/pdf-lib#limitations) 1.17.1（MIT），直接操作受控样本中的内容流。项目已有的 pdfLibAnnotations 构建块约 422 kB，gzip 约 176 kB。本实验模块仅供开发预览、测试和独立脚本调用，没有新增应用运行依赖或将其导入首屏。第一轮两份样本由 ReportLab 5.2.0 嵌入字体子集，第二、三轮由 Cairo 嵌入，编辑时只复用原来的字体。英文使用 Liberation Serif，中文使用 JetBrains Maple Mono，字体随附授权见 [英文](liberation-license.txt) 和 [中文](maple-license.txt)。
- 备选 PDFium 的[公开编辑接口](https://pdfium.googlesource.com/pdfium/+/refs/heads/main/public/fpdf_edit.h)包含 FPDFText_SetText 和 FPDFText_LoadFont。[源码许可](https://pdfium.googlesource.com/pdfium/+/refs/heads/main/LICENSE)及第三方依赖需按具体发行包复核。采用该方案还要分别构建和测量 Windows、Linux 原生库及 Web 的 WASM 包。此次没有引入或跑测 PDFium，包体和排版表现未测。
- 限制在独立的、同左边距的单行绘制语句。未覆盖任意 CMap、跨字体改写、富文本、复杂图形、旋转排版、多栏、缺字时重新嵌字和跨行重排。仅凭 ToUnicode 和字宽无法保证任意文档的字形可靠性。该方案也不适用于隐私涂销，未清理元数据、历史记录或其他位置出现的同一文字。
- 不满足要求时只返回带原因的建议文字，不产生文件。当前应用仍使用 27-B 的批注和笔记建议。尚未验证原生桌面保存流程及其他浏览器的下载兼容性。

## 本地复现

从项目根目录运行。目录已包含合成原件，无需安装字体或 Python 即可复核。独立脚本需要支持直接执行 TypeScript 的 Node（实测 26.15.0）以及 Poppler 命令行工具。它只写入本目录中固定命名的副本和验证记录。

```sh
node scripts/phase27-body-check.mjs
npm test -- tests/phase27BodyRevision.test.ts
```

若需重新生成第一轮合成原件，使用 [样本脚本](../../../scripts/phase27-body-samples.py) 及参数 `--english`、`--chinese` 指定 TrueType 字体。字体或生成器版本变化后需重跑复核并审阅差异。

第二轮样本可用 `python3 scripts/phase27-cid-sample.py` 重建。需要 Pycairo 及系统已安装的 JetBrains Maple Mono。首次验证前用 `pdffonts reports/phase27/body/cid-source.pdf` 确认输出为 CID TrueType、Identity-H，且字体、子集和 Unicode 列均为 yes。

第三轮另需 Liberation Serif。重建混排原件后重新运行独立复核脚本。

```sh
python3 scripts/phase27-cid-sample.py --mixed | node scripts/phase27-split-streams.mjs
node scripts/phase27-body-check.mjs
```

要复现下载测试，先运行 `npm run dev -- --host 127.0.0.1 --port 5297 --strictPort`，再从项目根目录的另一终端执行以下命令。下载文件与截图保存在临时目录中。

```sh
profile=$(mktemp -d /tmp/lexi-body-lab.XXXXXXXX)
env -i HOME="$profile" PATH=/usr/bin:/bin LANG=C.UTF-8 XDG_RUNTIME_DIR="$profile" electron43 --ozone-platform=headless --disable-gpu scripts/phase27-body-smoke.cjs
```
