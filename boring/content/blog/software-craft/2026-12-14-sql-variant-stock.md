---
title: "尺码和颜色分别都有货，为什么凑不出蓝色大码？"
date: 2026-12-14
draft: true
description: "现货只有红色大码与蓝色小码。页面把所有颜色和所有尺码分别取出，两个选项都能点亮。单独检查蓝色和大码，两次查询各有一行作证，但作证的衣服不同。把颜色与尺码放在同一对括号里比较，需要同一行同时满足。"
tldr: "单独检查蓝色和大码，两次查询各有一行作证，但作证的衣服不同。把颜色与尺码放在同一对括号里比较，需要同一行同时满足。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["组合键匹配", "SQLite", "集合与缺失"]
---

现货只有红色大码与蓝色小码。页面把所有颜色和所有尺码分别取出，两个选项都能点亮。

单独检查蓝色和大码，两次查询各有一行作证，但作证的衣服不同。把颜色与尺码放在同一对括号里比较，需要同一行同时满足。

以下示例使用 SQLite 3.55.0。

```sql
WITH stock(c,s) AS (VALUES('red','L'),('blue','S'))
SELECT ('blue' IN (SELECT c FROM stock)) AND ('L' IN (SELECT s FROM stock)) AS separate,
 ('blue','L') IN (SELECT c,s FROM stock) AS together;
```

```text
separate | together
1 | 0
```

把蓝色小码换成大码后，两列都为真。要检验组合筛选，至少准备一对单项齐全但组合恰好缺失的规格。

当用户已经选定蓝色时，尺码菜单应来自蓝色的可售行。还要排除库存已经归零的组合，避免把曾经存在误当成今天可买。

---

参考资料 · SQLite 官方文档 [Row Values](https://sqlite.org/rowvalue.html#rvinop)
