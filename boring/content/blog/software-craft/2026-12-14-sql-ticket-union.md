---
title: "两个售票口各卖一张票，合起来怎么只剩一张？"
date: 2026-12-14
draft: true
description: "东西两个窗口各卖了一张八十元的票。日报从两个窗口各取金额一列，再把结果叠起来求和。UNION 比较的是投影后留下的整行。只留下金额时，两张票完全一样。UNION ALL 则保留两行，两个售票口的交易都进入合计。"
tldr: "UNION 比较的是投影后留下的整行。只留下金额时，两张票完全一样。UNION ALL 则保留两行，两个售票口的交易都进入合计。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["并集消重", "SQLite", "集合与缺失"]
---

东西两个窗口各卖了一张八十元的票。日报从两个窗口各取金额一列，再把结果叠起来求和。

UNION 比较的是投影后留下的整行。只留下金额时，两张票完全一样。UNION ALL 则保留两行，两个售票口的交易都进入合计。

以下示例使用 SQLite 3.55.0。

```sql
WITH a(f) AS (VALUES(80)),b(f) AS (VALUES(80))
SELECT (SELECT sum(f) FROM (SELECT f FROM a UNION SELECT f FROM b)) AS merged,
 (SELECT sum(f) FROM (SELECT f FROM a UNION ALL SELECT f FROM b)) AS stacked;
```

```text
merged | stacked
80 | 160
```

把第二个窗口的票价改成九十元，两种合计都会变成一百七十元。票价不重复的数据测不出丢单。

保留票号可以识别不同票，却仍要知道票号能否跨窗口重复。要防重传，应核对交易身份，票面价格做不了这个决定。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#compound)
