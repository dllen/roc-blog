---
title: "给收件人找唯一地址，子查询只给一条就够吗？"
date: 2026-12-14
draft: true
description: "地址簿里有两个默认收货地址，编号分别是五和九。发货单只能显示一个地址，查询按编号从小到大读取。标量子查询把一列多行压成一个位置，这里拿走第一条。切换排序方向，显示的地址也会跟着变。旁边的计数才能说明“唯一”这个要求是否满足。"
tldr: "标量子查询把一列多行压成一个位置，这里拿走第一条。切换排序方向，显示的地址也会跟着变。旁边的计数才能说明“唯一”这个要求是否满足。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["标量子查询", "SQLite", "集合与缺失"]
---

地址簿里有两个默认收货地址，编号分别是五和九。发货单只能显示一个地址，查询按编号从小到大读取。

以下示例使用 SQLite 3.55.0。

```sql
WITH addr(id) AS (VALUES(5),(9))
SELECT (SELECT id FROM addr ORDER BY id) AS chosen,
 (SELECT id FROM addr ORDER BY id DESC) AS alternate,count(*) AS candidates FROM addr;
```

```text
chosen | alternate | candidates
5 | 9 | 2
```

标量子查询把一列多行压成一个位置，这里拿走第一条。切换排序方向，显示的地址也会跟着变。旁边的计数才能说明“唯一”这个要求是否满足。

删去五号地址后，正排倒排都选中九。只有一条默认记录的演示环境，会让两种优先级看起来完全一致。

若业务允许多个备选，就明确选择优先级。若只能有一个默认地址，应把零个和多个都列为需要处理的情况。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#subq)
