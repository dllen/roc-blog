---
title: "全部门店都上报过，为什么还少两张日报？"
date: 2026-12-14
draft: true
description: "甲乙两店连续两天各交一张表。甲只在第一天交，乙只在第二天交。单独检查店名和日期，两列都没有缺项。先把两个名单做笛卡尔积，每一家店配上每一天。四个应交位置里，查询排掉已出现的组合，直接留下需要追问的店和日期。"
tldr: "先把两个名单做笛卡尔积，每一家店配上每一天。四个应交位置里，查询排掉已出现的组合，直接留下需要追问的店和日期。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["组合缺口", "SQLite", "关联粒度"]
---

甲乙两店连续两天各交一张表。甲只在第一天交，乙只在第二天交。单独检查店名和日期，两列都没有缺项。

以下示例使用 SQLite 3.55.0。

```sql
WITH store(s) AS (VALUES('A'),('B')), days(d) AS (VALUES(1),(2)),
 log(s,d) AS (VALUES('A',1),('B',2))
SELECT s,d FROM store CROSS JOIN days
WHERE NOT EXISTS(SELECT 1 FROM log l WHERE l.s=store.s AND l.d=days.d)
ORDER BY s,d;
```

```text
s | d
"A" | 2
"B" | 1
```

先把两个名单做笛卡尔积，每一家店配上每一天。四个应交位置里，查询排掉已出现的组合，直接留下需要追问的店和日期。

乙店补交第一天的日报后，只应剩下甲店第二天这一格。如果清单突然空了，排查条件是否只比较了日期。

若乙第二天才开业，把开业日写进应交条件。只在现有日报上分组，连一家从没上报的店都不会出现。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#crossjoin)
