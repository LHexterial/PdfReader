# WP11 搜索性能复测

按 brief §4.4、WP2 和 WP3 的口径，在 Node.js v26.15.0、Vitest v5.1.2 下串行运行已有测试。两份测试文件共 12 项通过。下表取同一次输出，耗时保留两位小数。

```sh
node_modules/.bin/vitest run --silent=false --no-file-parallelism tests/phase23FullText.test.ts tests/phase23Catalogue.test.ts
```

| 指标 | 实测 | 上限 |
| --- | ---: | ---: |
| 全文候选页 | 1.87 ms | 60 ms |
| 前 20 条摘要追加耗时 | 3.65 ms | 40 ms |
| 目录构建（13 个时间片） | 61.02 ms | 200 ms |
| 最长时间片 | 3.92 ms | 8 ms |
| 50 次目录查询中位数 | 0.58 ms | 15 ms |
| 目录查询 P95 | 2.11 ms | — |
| 目录映射估算占用 | 7,030,694 B | 8,388,608 B |

全文测试先为 200 份中英混合文档的 600 个短页构建索引，使用内存存储查询短语 `"label smoothing"`。以 `onCandidates` 回调为界，分别计时至候选页就绪和返回 20 条命中。计时不含 PDF 提取、建索引和真实 IndexedDB 读取。

目录测试使用 `createLibrary200()` 的 25,300 条记录，从调用 `ready()` 到完成计时。查询覆盖全部类型，每次最多返回 20 条，不含界面防抖。内存值由 `engine.stats()` 按数组容量及映射等结构估算，包含倒排表分配的 2,867,200 B，未测浏览器堆。
