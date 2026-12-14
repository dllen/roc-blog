---
title: "两个车间的平均次品率，停工那天要算零吗？"
date: 2026-12-14
draft: true
description: "甲生产十件有一件次品，乙停工。看板需要展示平均次品率，负责人考虑把除零产生的空值填成零。忽略无产量的车间，平均只包括甲。填零会让没有生产的乙获得与零次品车间同样的权重。把全厂次品数除以总产量又回答了按件统计的问题。"
tldr: "忽略无产量的车间，平均只包括甲。填零会让没有生产的乙获得与零次品车间同样的权重。把全厂次品数除以总产量又回答了按件统计的问题。"
taxonomies:
  tags: ["SQLite", "SQL", "数值与类型"]
keywords: ["除零缺失", "SQLite", "数值与类型"]
---

甲生产十件有一件次品，乙停工。看板需要展示平均次品率，负责人考虑把除零产生的空值填成零。

以下示例使用 SQLite 3.55.0。

```sql
WITH shop(bad,n) AS (VALUES(1,10),(0,0))
SELECT avg(1.0*bad/n) AS active,avg(coalesce(1.0*bad/n,0)) AS filled,
 1.0*sum(bad)/sum(n) AS per_item FROM shop;
```

```text
active | filled | per_item
0.1 | 0.05 | 0.1
```

忽略无产量的车间，平均只包括甲。填零会让没有生产的乙获得与零次品车间同样的权重。把全厂次品数除以总产量又回答了按件统计的问题。

若乙实际做了九十件且全部合格，两个车间的算术平均是百分之五，全厂按件却只有百分之一。

若乙产生了返修件却没有本期产量，简单合并会让分子和分母覆盖不同批次。检查比率还要检查两列属于哪批产品。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#avg)
