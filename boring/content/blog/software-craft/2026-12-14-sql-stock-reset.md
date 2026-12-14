---
title: "盘点后重新起算库存，怎样让前一天的误差停在昨天？"
date: 2026-12-14
draft: true
description: "仓库期初有十件，第二天出三件。第三天重新盘点得到五件，第四天进两件。盘点行写的是当时实数，出入库行写的是变化量。每遇到盘点把组号加一。组内从盘点值开始累加，第四天得到七件。如果把五件当新增入库，第四天就会多出盘点前留下的七件。"
tldr: "每遇到盘点把组号加一。组内从盘点值开始累加，第四天得到七件。如果把五件当新增入库，第四天就会多出盘点前留下的七件。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["滚动库存", "SQLite", "递归与序列"]
---

仓库期初有十件，第二天出三件。第三天重新盘点得到五件，第四天进两件。盘点行写的是当时实数，出入库行写的是变化量。

每遇到盘点把组号加一。组内从盘点值开始累加，第四天得到七件。如果把五件当新增入库，第四天就会多出盘点前留下的七件。

以下示例使用 SQLite 3.55.0。

```sql
WITH log(i,reset,n) AS (VALUES(1,1,10),(2,0,-3),(3,1,5),(4,0,2)),
 g AS (SELECT *,sum(reset) OVER(ORDER BY i) AS batch FROM log)
SELECT i,sum(n) OVER(ORDER BY i) AS naive,
 sum(n) OVER(PARTITION BY batch ORDER BY i) AS stock FROM g ORDER BY i;
```

```text
i | naive | stock
1 | 10 | 10
2 | 7 | 7
3 | 12 | 5
4 | 14 | 7
```

若第三天其实是进货五件，取消那次盘点标记，两列最后都会得到十四件。数量本身没变，改变库存的是这行记录的含义。

盘点与出入库发生在同一天时，要知道盘点是否已包含那笔变化。没有可排序的操作序号，窗口函数也无法还原交接时刻。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#aggwinfunc)
