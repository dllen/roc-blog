---
title: "一月一日，为什么周报会写成去年的第 53 周？"
date: 2026-12-14
draft: true
description: "取二〇二一年元旦。财务按自然年做年报，运营按周一开始的 ISO 周做周报。有人把自然年份和周数直接拼起来。这一周的星期四仍落在二〇二〇年。周所属的年份要和周号一起算。左侧把自然年接到周号上，生成了看似合理却归错年度的标签。"
tldr: "这一周的星期四仍落在二〇二〇年。周所属的年份要和周号一起算。左侧把自然年接到周号上，生成了看似合理却归错年度的标签。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["周年编号", "SQLite", "时间边界"]
---

取二〇二一年元旦。财务按自然年做年报，运营按周一开始的 ISO 周做周报。有人把自然年份和周数直接拼起来。

这一周的星期四仍落在二〇二〇年。周所属的年份要和周号一起算。左侧把自然年接到周号上，生成了看似合理却归错年度的标签。

以下示例使用 SQLite 3.55.0。

```sql
WITH calendar(d) AS (VALUES('2021-01-01'))
SELECT strftime('%Y-W%V',d) AS mixed,strftime('%G-W%V',d) AS iso_week FROM calendar;
```

```text
mixed | iso_week
"2021-W53" | "2020-W53"
```

把测试日换到一月四日，两个标签都写成新年第一周。跨年前后的周一与周五更值得放在一起看。

跨年测试可以把同一周从周一列到周日，检查七天是否获得同一个周键。按自然年切分的不完整首周属于另一种规则。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#strftm)
