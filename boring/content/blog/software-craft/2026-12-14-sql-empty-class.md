---
title: "没人交卷的班级，也能算全员及格吗？"
date: 2026-12-14
draft: true
description: "三个班里，一班只有合格记录，二班有不及格，三班没有交卷。评优规则被写成“查不到一张不及格的答卷”。一班和三班都会满足否定条件。加上至少有一张答卷，才能去掉空班。要判断全班学生，光看这一步仍然不够。"
tldr: "一班和三班都会满足否定条件。加上至少有一张答卷，才能去掉空班。要判断全班学生，光看这一步仍然不够。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["空集合全称", "SQLite", "集合与缺失"]
---

三个班里，一班只有合格记录，二班有不及格，三班没有交卷。评优规则被写成“查不到一张不及格的答卷”。

一班和三班都会满足否定条件。加上至少有一张答卷，才能去掉空班。要判断全班学生，光看这一步仍然不够。

以下示例使用 SQLite 3.55.0。

```sql
WITH class(id) AS (VALUES(1),(2),(3)),mark(c,n) AS (VALUES(1,80),(2,30))
SELECT id,EXISTS(SELECT 1 FROM mark WHERE c=id) AS has_paper FROM class
WHERE NOT EXISTS(SELECT 1 FROM mark WHERE c=id AND n<60) ORDER BY id;
```

```text
id | has_paper
1 | 1
3 | 0
```

二班的分数若还没录入，查询也会把它留下。既有试卷又没发现低分，仍可能只是老师还没批完。

拿花名册逐个找有效且合格的答卷，才能覆盖没有交卷的人。还要约定缺考与零分是否同等处理。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#exists_op)
