---
title: "首页要给每个分类两张图，为什么总有分类消失？"
date: 2026-12-14
draft: true
description: "图库里甲类有九、八、七分三张图，乙类只有六分一张。首页最多四个位置，每类至多放两张。把序号按类别重新从一开始，甲类第三张就会出局，乙类唯一的一张能留下。最终页面只有三张，第四个位置缺少符合条件的图片。"
tldr: "把序号按类别重新从一开始，甲类第三张就会出局，乙类唯一的一张能留下。最终页面只有三张，第四个位置缺少符合条件的图片。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["分类配额", "SQLite", "排序与取样"]
---

图库里甲类有九、八、七分三张图，乙类只有六分一张。首页最多四个位置，每类至多放两张。

以下示例使用 SQLite 3.55.0。

```sql
WITH photo(c,s) AS (VALUES('A',9),('A',8),('A',7),('B',6)),
 ranked AS (SELECT c,s,row_number() OVER(PARTITION BY c ORDER BY s DESC) AS i FROM photo)
SELECT c,s FROM ranked WHERE i<=2 ORDER BY s DESC;
```

```text
c | s
"A" | 9
"A" | 8
"B" | 6
```

把序号按类别重新从一开始，甲类第三张就会出局，乙类唯一的一张能留下。最终页面只有三张，第四个位置缺少符合条件的图片。

给乙类再添一张五分图片，四个位置就满了。甲类七分图仍然进不来，分类上限依旧在生效。

如果允许拿别类剩余的图补位，就把“每类最多两张”改成优先分配。类别内同分还要指定稳定的次序。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
