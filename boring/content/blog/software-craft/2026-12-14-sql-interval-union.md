---
title: "合并维修时间段，为什么只看上一条结束时间会算错？"
date: 2026-12-14
draft: true
description: "三次维修分别覆盖一到十点、二到三点、五到六点。后两次都被第一段包含。若把每次当成独立停机，重复的时间就会多算。五点开始的任务向前看一行，只能看见三点结束。把之前所有任务的结束时间取最大值，才知道维修一直覆盖到十点。结果最后两列分别标出两种规则发现的断点。"
tldr: "五点开始的任务向前看一行，只能看见三点结束。把之前所有任务的结束时间取最大值，才知道维修一直覆盖到十点。结果最后两列分别标出两种规则发现的断点。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["区间合并", "SQLite", "递归与序列"]
---

三次维修分别覆盖一到十点、二到三点、五到六点。后两次都被第一段包含。若把每次当成独立停机，重复的时间就会多算。

以下示例使用 SQLite 3.55.0。

```sql
WITH slot(a,b) AS (VALUES(1,10),(2,3),(5,6)),
 prev AS (SELECT a,lag(b) OVER(ORDER BY a) AS last_end,
 max(b) OVER(ORDER BY a ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS reach FROM slot)
SELECT a,last_end,reach,a>last_end AS split1,a>reach AS split2 FROM prev ORDER BY a;
```

```text
a | last_end | reach | split1 | split2
1 | NULL | NULL | NULL | NULL
2 | 10 | 10 | 0 | 0
5 | 3 | 10 | 1 | 0
```

五点开始的任务向前看一行，只能看见三点结束。把之前所有任务的结束时间取最大值，才知道维修一直覆盖到十点。结果最后两列分别标出两种规则发现的断点。

把第一段缩到四点，五点前才真正出现空档。此时两种断点标记都亮起，嵌套区间的错误也就不容易看见了。

这里把首尾相接视为连续。若相接也要另开工单，把严格大于改成大于等于。起点相同的多条记录需要稳定的次序。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#frameboundary)
