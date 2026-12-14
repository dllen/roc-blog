---
title: "借走两把同款椅子，还了一把，差集怎么空了？"
date: 2026-12-14
draft: true
description: "器材室只登记型号。借出清单有两行 A，归还清单有一行 A。工作人员用 EXCEPT 找没归还的型号。A 已经在归还清单里出现，差集就不含它了。把每次借出记为正一、归还记为负一，合计才保留同款物件的数量差。"
tldr: "A 已经在归还清单里出现，差集就不含它了。把每次借出记为正一、归还记为负一，合计才保留同款物件的数量差。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["差集重数", "SQLite", "集合与缺失"]
---

器材室只登记型号。借出清单有两行 A，归还清单有一行 A。工作人员用 EXCEPT 找没归还的型号。

以下示例使用 SQLite 3.55.0。

```sql
WITH loan(x) AS (VALUES('A'),('A')),back(x) AS (VALUES('A'))
SELECT (SELECT count(*) FROM (SELECT x FROM loan EXCEPT SELECT x FROM back)) AS kinds,
 (SELECT count(*) FROM loan)-(SELECT count(*) FROM back) AS owed;
```

```text
kinds | owed
0 | 1
```

A 已经在归还清单里出现，差集就不含它了。把每次借出记为正一、归还记为负一，合计才保留同款物件的数量差。

等第二把 A 也还回来，差集前后都为空，数量余额才从一降到零。型号齐了和数量齐了是两件事。

多种型号要按型号各算各的余额。若每把椅子都有独立编号，按编号做差集还能直接列出该去找哪一把。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#compound)
