---
title: "两笔同价订单，为什么去重后少收了一笔钱？"
date: 2026-12-14
draft: true
description: "导入表出现三行，单号一重复上报了十元，单号二也卖了十元。财务要去掉重复上传的那一行。直接求和会多算一次。把 DISTINCT 放在金额前，两个合法单号又只剩一种金额。子查询保留单号与金额这对信息，才只去掉完全相同的上报。"
tldr: "直接求和会多算一次。把 DISTINCT 放在金额前，两个合法单号又只剩一种金额。子查询保留单号与金额这对信息，才只去掉完全相同的上报。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["独立金额", "SQLite", "报表分母"]
---

导入表出现三行，单号一重复上报了十元，单号二也卖了十元。财务要去掉重复上传的那一行。

以下示例使用 SQLite 3.55.0。

```sql
WITH bill(id,fee) AS (VALUES(1,10),(1,10),(2,10))
SELECT sum(fee) AS raw,sum(DISTINCT fee) AS by_fee,
 (SELECT sum(fee) FROM (SELECT DISTINCT id,fee FROM bill)) AS by_pair FROM bill;
```

```text
raw | by_fee | by_pair
30 | 10 | 20
```

直接求和会多算一次。把 DISTINCT 放在金额前，两个合法单号又只剩一种金额。子查询保留单号与金额这对信息，才只去掉完全相同的上报。

如果一号单的第二条记录写成十二元，按单号与金额去重也会合计三十二元。缺少改价顺序时，无法判定该收多少。

若同一单号后来改价，保留二元组仍会有两行。可以按单号查不同金额的个数，把冲突交给有版本依据的规则处理。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#syntax)
