---
title: "高分优先、同分小号优先，下一页该往哪边找？"
date: 2026-12-14
draft: true
description: "榜单按分数降序，同分按编号升序。书签停在九十分的五号，后来还有同分七号和八十分二号。整对字段直接取小于，会拿回同分三号，反倒漏掉七号。把方向拆开写，低分直接放行，同分才检查编号是否更大。"
tldr: "整对字段直接取小于，会拿回同分三号，反倒漏掉七号。把方向拆开写，低分直接放行，同分才检查编号是否更大。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["混序游标", "SQLite", "排序与取样"]
---

榜单按分数降序，同分按编号升序。书签停在九十分的五号，后来还有同分七号和八十分二号。

以下示例使用 SQLite 3.55.0。

```sql
WITH ranklist(s,id) AS (VALUES(90,3),(90,5),(90,7),(80,2))
SELECT id,(s,id)<(90,5) AS pair_less,
 s<90 OR (s=90 AND id>5) AS after_bookmark FROM ranklist ORDER BY s DESC,id;
```

```text
id | pair_less | after_bookmark
3 | 1 | 0
5 | 0 | 0
7 | 0 | 1
2 | 1 | 1
```

整对字段直接取小于，会拿回同分三号，反倒漏掉七号。把方向拆开写，低分直接放行，同分才检查编号是否更大。

把七号降到八十九分，两种规则都接纳它，三号却仍会被误带回来。只检查漏项还不够。

写完条件后，拿书签前一名、书签本人和后一名做检查。只放分数各不相同的样本，会让错误的比较方向藏起来。

---

参考资料 · SQLite 官方文档 [Row Values](https://sqlite.org/rowvalue.html#row_value_comparisons)
