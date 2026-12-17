# FX0 · 双语文案与计时断言

从 `phase23-library` 的 `208663c` 创建独立工作树和分支 `phase23/fx0-copy-and-budgets`。
`99fb926` 在 `design/phase23/copy/strings.md`、`src/i18n/en.ts` 和 `src/i18n/zh-CN.ts` 添加六条文案。
`eb5aa37` 新增 `tests/budget.ts`，调整下列五个文件的 11 处计时断言。三次全量测试和一次严格性能测试均通过。

## Deviations

None.

## Open questions

None.

## Contracts

`fixup.md` §3 的原表放在 Release 之前。两种语言的键集相同，各 1,201 个键。逐条核对新增键在原词典中不存在、在新词典中各出现一次，文本及占位符与裁定一致。所有中文值均无结尾句号。现有 `phase23Assets` 覆盖全部 161 行。文案的界面接入留给 FX1–FX3。

`tests/budget.ts` 第 1 行导出 `PERF = process.env.LEXIPDF_PERF === '1'`，第 3–5 行导出 `budget(ms: number): number`。后续测试从 `./budget` 导入，传入原始毫秒上限。独立检查了全部七种上限，环境变量为 `1` 时返回原值，未设置、`0` 和 `true` 时返回四倍。

## Sizes

同一工作树前后分别执行 `npm run build`，按文件原始字节计量。

| 产物 | 变更前 B | 变更后 B | 增量 B |
| --- | ---: | ---: | ---: |
| index JS | 227,057 | 227,057 | 0 |
| index CSS | 131,047 | 131,047 | 0 |
| en JS | 56,610 | 57,026 | +416 |
| message JS（简体中文） | 56,542 | 56,934 | +392 |
| R38 首次加载 JS（排除两份词典） | 759,161 | 759,161 | 0 |

无新增分块。去除内容哈希后，`dist/sw.js` 中 50 项 CORE_ASSETS 的成员及顺序一致。未增加懒加载模块或 worker。按复核给出的 749,093 B 参考基线，现有增长仍为 10,068 B，M2 由 FX3 复测和处理。

## Performance

严格模式实测，单位为 ms。断言使用未舍入的测量值。

| 指标 | 实测 | 严格上限 | 常规上限 |
| --- | ---: | ---: | ---: |
| 目录构建，25,300 条记录 | 59.163 | 200 | 800 |
| 最长时间片，共 13 片 | 3.635 | 8 | 32 |
| 50 次目录查询中位数 | 0.448 | 15 | 60 |
| 全文候选页，200 份文档、600 页 | 1.590 | 60 | 240 |
| 前 20 条摘要追加耗时 | 2.876 | 40 | 160 |
| 200 份文档生成卡片模型 | 2.00 | 30 | 120 |
| 500 份文档首屏渲染，挂载 22 张卡片 | 26.5 | 100 | 400 |

目录查询 P95 为 3.174 ms。映射估算占用 7,030,694 B，其中倒排表分配 2,867,200 B。内存上限保持 8,388,608 B。

全桌搜索使用 library200 和 24 份压缩索引。各列为 ms，未调用的引擎记为 0。引擎可并行，最后一列单独计时。

| 范围 | 查询 | 目录 | 候选 | 摘要 | 全文合计 | 全桌合计 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 严格上限 | | 15 | 60 | 40 | 100 | — |
| 常规上限 | | 60 | 240 | 160 | 400 | — |
| notes | replicate | 0.305 | 0 | 0 | 0 | 0.376 |
| notes | replicate ablation | 0.195 | 0 | 0 | 0 | 0.224 |
| words | ablation | 0.308 | 0 | 0 | 0 | 0.327 |
| everything | LLM | 0.633 | 1.269 | 0.007 | 1.276 | 1.373 |
| full-text | "label smoothing" | 0 | 0.206 | 3.787 | 3.993 | 4.057 |
| everything | ablation | 0.778 | 0.860 | 0.919 | 1.779 | 1.820 |

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None | 不适用。FX0 未修改界面或交互。 |

## Tests

Node 26.15.0，Vitest 5.1.2。`npx tsc --noEmit` 和 `npm run build` 通过。Phase 23 对比度 69/69，间距检查 38 处光学校正、0 处未标记。

三次连续执行 `npx vitest run`，未指定 worker 数，未重试。随后按 §4.1 执行一次严格测试。

| 运行 | 通过文件 | 通过测试 | 失败 / 跳过 | 耗时 |
| --- | ---: | ---: | ---: | ---: |
| 全量 1 | 159 | 1,995 | 0 / 0 | 14.28 s |
| 全量 2 | 159 | 1,995 | 0 / 0 | 13.18 s |
| 全量 3 | 159 | 1,995 | 0 / 0 | 14.02 s |
| 严格性能 | 5 | 48 | 0 / 0 | 3.44 s |

```bash
LEXIPDF_PERF=1 npx vitest run tests/phase23Catalogue.test.ts tests/phase23FullText.test.ts tests/phase23DeskSearchEngine.test.ts tests/phase23LibraryModel.test.ts tests/phase23Library.test.tsx --maxWorkers=1
```

下表列出全部既有测试改动，行号以 `eb5aa37` 为准。无新增测试用例。内存中撤去导入及包装后，所有 Phase 23 测试与基线逐字节一致，包含计数、时间片数量、内存、虚拟时钟、挂载数及滚动断言。

| 文件 | 导入行 | 断言行及传给 budget 的原始上限（ms） |
| --- | ---: | --- |
| `tests/phase23Catalogue.test.ts` | 4 | 41 中位数 15，42 构建 200，44 最长时间片 8 |
| `tests/phase23FullText.test.ts` | 2 | 33 候选 60，34 摘要 40 |
| `tests/phase23DeskSearchEngine.test.ts` | 7 | 405 目录 15，406 候选 60，407 摘要 40，408 全文合计 100 |
| `tests/phase23LibraryModel.test.ts` | 2 | 37 模型构建 30 |
| `tests/phase23Library.test.tsx` | 6 | 140 首屏渲染 100 |

## Temporary edits for evidence

未临时修改源码或测试。工作树复用现有依赖的本地副本。仅在严格测试的 shell 中取消设置 `CODEX_THREAD_ID`，让 Vitest 默认报告器显示通过用例的计时日志。对比度脚本在临时目录运行副本以避免改写套件报告。构建副本与日志均未提交。

## Evidence index

仅 `design/phase23/evidence/FX0/notes.md`，无截图。

## Approvals

| What was asked | Who answered | Answer |
| --- | --- | --- |
| 六条文案及键名 | lead review 2026-12-17 | 按 fixup.md §3 原样加入文案表及两个词典。 |
| H2 并行测试计时余量 | lead review 2026-12-17 | §4.1 允许常规耗时断言使用四倍上限。严格测试保留原始上限，其他断言保持不变。 |

未申请其他例外。
