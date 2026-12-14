---
title: "去时六十，回时三十，平均车速是多少？"
date: 2026-12-14
draft: true
description: "骑车往返各六十公里。去程用一小时，回程用了两小时。日志按行程记录距离和用时，每一行都能算出时速。给两段时速相同权重会得到四十五。慢速那一段却占了全程三分之二的时间，所以码表上的全程均速只有四十。"
tldr: "给两段时速相同权重会得到四十五。慢速那一段却占了全程三分之二的时间，所以码表上的全程均速只有四十。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["平均车速", "SQLite", "报表分母"]
---

骑车往返各六十公里。去程用一小时，回程用了两小时。日志按行程记录距离和用时，每一行都能算出时速。

以下示例使用 SQLite 3.55.0。

```sql
WITH ride(km,h) AS (VALUES(60,1),(60,2))
SELECT avg(1.0*km/h) AS per_leg,
       1.0*sum(km)/sum(h) AS whole_ride FROM ride;
```

```text
per_leg | whole_ride
45.0 | 40.0
```

给两段时速相同权重会得到四十五。慢速那一段却占了全程三分之二的时间，所以码表上的全程均速只有四十。

改骑三十公里再用一小时回来，两段用时相同，均速恰好也是四十五。平均时速成立的条件是时间权重相等。

试着把回程从中间截开，分成两段各一小时的匀速记录。全程距离与用时没动，按段平均却取决于你在哪里按了分段键。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#avg)
