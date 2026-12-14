---
title: "地区分布有三行，为什么地区总数只写二？"
date: 2026-12-14
draft: true
description: "四笔寄件里有南区、北区，另两笔没有地区。汇总页用分组生成地区列表，标题用去重计数展示地区总数。两个 NULL 在分组时落入同一组。COUNT DISTINCT 只数非空值，因此标题里的二恰好对应两处已知地区。"
tldr: "两个 NULL 在分组时落入同一组。COUNT DISTINCT 只数非空值，因此标题里的二恰好对应两处已知地区。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["空值分组", "SQLite", "集合与缺失"]
---

四笔寄件里有南区、北区，另两笔没有地区。汇总页用分组生成地区列表，标题用去重计数展示地区总数。

以下示例使用 SQLite 3.55.0。

```sql
WITH parcel(region) AS (VALUES('N'),('S'),(NULL),(NULL))
SELECT count(DISTINCT region) AS known,
 (SELECT count(*) FROM (SELECT region FROM parcel GROUP BY region)) AS groups_found FROM parcel;
```

```text
known | groups_found
2 | 3
```

两个 NULL 在分组时落入同一组。COUNT DISTINCT 只数非空值，因此标题里的二恰好对应两处已知地区。

把一笔未知地区换成空字符串，列表变成四组，已知值计数变成三。若空串也表示未填，需要在统计前统一口径。

给空组显示“待补录”能解释第三行。直接把缺失值写成一个真实地区名，等该地区真的出现时，两组会被合并。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#count)
