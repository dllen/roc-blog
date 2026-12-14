---
title: "已登记的箱子都签收了，就能认定订单完成了吗？"
date: 2026-12-14
draft: true
description: "一张订单约定三箱。物流表只有两箱的记录，状态全是已签收。对已知记录检查是否有未完成项，结果看起来很干净。从应发箱号出发，给每一箱找签收凭证。两列分别数已经交付的行和仍然缺凭证的箱号。第三箱的缺席现在可以被准确计入。"
tldr: "从应发箱号出发，给每一箱找签收凭证。两列分别数已经交付的行和仍然缺凭证的箱号。第三箱的缺席现在可以被准确计入。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["全部完成", "SQLite", "关联粒度"]
---

一张订单约定三箱。物流表只有两箱的记录，状态全是已签收。对已知记录检查是否有未完成项，结果看起来很干净。

以下示例使用 SQLite 3.55.0。

```sql
WITH expected(i) AS (VALUES(1),(2),(3)),
 received(i) AS (VALUES(1),(2))
SELECT (SELECT count(*) FROM received) AS scans,count(*) AS missing
FROM expected e WHERE NOT EXISTS(SELECT 1 FROM received r WHERE r.i=e.i);
```

```text
scans | missing
2 | 1
```

从应发箱号出发，给每一箱找签收凭证。两列分别数已经交付的行和仍然缺凭证的箱号。第三箱的缺席现在可以被准确计入。

让一号箱被重复扫到，左侧正好变成三，右侧仍缺一。两份清单长度相同也可能存在未签收项。

直接比较签收行数和箱数也不牢靠。第一箱多扫一次就能把总数凑到三，第三箱仍然下落不明。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#exists_op)
