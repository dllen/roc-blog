---
title: "把两个编号拼起来去重，为什么丢了一组？"
date: 2026-12-14
draft: true
description: "书库按柜号和层号定位。第一柜第二十三层与第十二柜第三层是两个位置。有人把两列转成文本拼接后统计位置数。两条路径都生成 123。即使拼接没有截断，组合的边界也已经丢掉。让子查询直接返回不同的两列，外层数行，位数怎么变都能区分。"
tldr: "两条路径都生成 123。即使拼接没有截断，组合的边界也已经丢掉。让子查询直接返回不同的两列，外层数行，位数怎么变都能区分。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["组合去重", "SQLite", "集合与缺失"]
---

书库按柜号和层号定位。第一柜第二十三层与第十二柜第三层是两个位置。有人把两列转成文本拼接后统计位置数。

以下示例使用 SQLite 3.55.0。

```sql
WITH slot(a,b) AS (VALUES(1,23),(12,3))
SELECT count(DISTINCT a||b) AS glued,
 (SELECT count(*) FROM (SELECT DISTINCT a,b FROM slot)) AS pairs FROM slot;
```

```text
glued | pairs
1 | 2
```

两条路径都生成 123。即使拼接没有截断，组合的边界也已经丢掉。让子查询直接返回不同的两列，外层数行，位数怎么变都能区分。

若第二个层号缺失，拼接去重仍返回一。上次是一串文本撞在一起，这次则是空值没有进入计数。

分隔符只在字段不能包含它、或双方实现一致的转义时安全。遇到缺失层号还要决定该保留一个未知位置，还是整行排除。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#distinct)
