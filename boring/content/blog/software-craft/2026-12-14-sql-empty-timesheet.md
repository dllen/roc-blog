---
title: "怎样分清一张空工单和一张没填工时的工单？"
date: 2026-12-14
draft: true
description: "一号工单还没有操作，二号有一条操作记录，工时待补。把工单与工时表关联后，两张表单上的工时栏都空着。左连接给没有匹配项的一号留了一个位置。数行，两边都是一。数工时，两边都是零。只有数明细侧保证非空的记录编号，才能分清哪张需要催填。"
tldr: "左连接给没有匹配项的一号留了一个位置。数行，两边都是一。数工时，两边都是零。只有数明细侧保证非空的记录编号，才能分清哪张需要催填。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["没有明细", "SQLite", "关联粒度"]
---

一号工单还没有操作，二号有一条操作记录，工时待补。把工单与工时表关联后，两张表单上的工时栏都空着。

左连接给没有匹配项的一号留了一个位置。数行，两边都是一。数工时，两边都是零。只有数明细侧保证非空的记录编号，才能分清哪张需要催填。

以下示例使用 SQLite 3.55.0。

```sql
WITH job(j) AS (VALUES(1),(2)), entry(e,j,h) AS (VALUES(8,2,NULL))
SELECT job.j,count(*) AS rows_seen,count(e) AS events,count(h) AS measured
FROM job LEFT JOIN entry ON job.j=entry.j GROUP BY job.j ORDER BY job.j;
```

```text
j | rows_seen | events | measured
1 | 1 | 0 | 0
2 | 1 | 1 | 0
```

给二号补填零小时，明细数保持一，有工时的记录数才从零升到一。这个零是一次明确填写。

若把可为空的备注当计数依据，会再次混淆。选一列只有匹配成功才会出现、并且匹配成功就一定有值的字段。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#fromclause)
