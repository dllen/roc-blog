---
title: "“通过”和“未通过”加起来，怎么少了一份申请？"
date: 2026-12-14
draft: true
description: "审批表有通过、拒绝和待审三种记录，分别写成一、零与空值。两个页签用一个条件和它的否定来切分列表。NOT 遇到未知仍是未知。待审在两个页签里都进不去。把第二个条件写成 IS NOT 1，才会得到所有尚未通过的记录。"
tldr: "NOT 遇到未知仍是未知。待审在两个页签里都进不去。把第二个条件写成 IS NOT 1，才会得到所有尚未通过的记录。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["逻辑补集", "SQLite", "集合与缺失"]
---

审批表有通过、拒绝和待审三种记录，分别写成一、零与空值。两个页签用一个条件和它的否定来切分列表。

以下示例使用 SQLite 3.55.0。

```sql
WITH app(ok) AS (VALUES(1),(0),(NULL))
SELECT count(*) FILTER(WHERE ok=1) AS yes,
 count(*) FILTER(WHERE NOT(ok=1)) AS denied,
 count(*) FILTER(WHERE ok IS NOT 1) AS remaining FROM app;
```

```text
yes | denied | remaining
1 | 1 | 2
```

NOT 遇到未知仍是未知。待审在两个页签里都进不去。把第二个条件写成 IS NOT 1，才会得到所有尚未通过的记录。

试着新增状态二代表复议。简单取反会把它并进拒绝组，正式驳回最好明确写成等于零。

若“未通过”在界面上指正式驳回，就要给待审一个独立入口。验收时数三个状态的总和，并检查任意两组是否重叠。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#booleanexpr)
