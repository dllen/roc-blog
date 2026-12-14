---
title: "把标签展开以后，没有标签的文章去哪儿了？"
date: 2026-12-14
draft: true
description: "文章一有两个标签，文章二保存了一个空数组。报表需要给所有文章附上标签数，没打标签的也要显示零。左连接让第二篇文章保留一行。数星号时它会得到一，数数组元素的下标才得到零。直接用内连接则连文章编号也看不到。"
tldr: "左连接让第二篇文章保留一行。数星号时它会得到一，数数组元素的下标才得到零。直接用内连接则连文章编号也看不到。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["展开标签", "SQLite", "JSON"]
---

文章一有两个标签，文章二保存了一个空数组。报表需要给所有文章附上标签数，没打标签的也要显示零。

以下示例使用 SQLite 3.55.0。

```sql
WITH post(id,tags) AS (VALUES(1,'[1,2]'),(2,'[]'))
SELECT p.id,count(*) AS rows_seen,count(j.key) AS slots,count(j.value) AS filled
FROM post p LEFT JOIN json_each(p.tags) j ON 1 GROUP BY p.id ORDER BY p.id;
```

```text
id | rows_seen | slots | filled
1 | 2 | 2 | 2
2 | 1 | 0 | 0
```

左连接让第二篇文章保留一行。数星号时它会得到一，数数组元素的下标才得到零。直接用内连接则连文章编号也看不到。

空数组改成仅含一个 null 的数组，位置数会升到一，有值的标签数仍是零。

如果数组可以包含 JSON 空值，按元素内容计数会漏掉这种位置。确认报表要数标签槽位还是有效标签，两者可能不同。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jeach)
