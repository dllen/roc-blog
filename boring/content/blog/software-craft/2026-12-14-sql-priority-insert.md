---
title: "插进一个紧急级别，工单列表为什么把它放到了最后？"
date: 2026-12-14
draft: true
description: "值班列表用数字一代表紧急、二代表普通。新级别零更紧急，旧查询却只认识一和二，其他值一律排到末尾。CASE 里的兜底三吞掉了新级别。直接按数字排会让零领先。两列顺序只有在业务优先级与编号大小同步时才会一致。"
tldr: "CASE 里的兜底三吞掉了新级别。直接按数字排会让零领先。两列顺序只有在业务优先级与编号大小同步时才会一致。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["优先级", "SQLite", "排序与取样"]
---

值班列表用数字一代表紧急、二代表普通。新级别零更紧急，旧查询却只认识一和二，其他值一律排到末尾。

以下示例使用 SQLite 3.55.0。

```sql
WITH ticket(p) AS (VALUES(0),(1),(2))
SELECT p,CASE p WHEN 1 THEN 1 WHEN 2 THEN 2 ELSE 3 END AS old_priority,
 row_number() OVER(ORDER BY p) AS numeric_position FROM ticket ORDER BY old_priority,p;
```

```text
p | old_priority | numeric_position
1 | 1 | 2
2 | 2 | 3
0 | 3 | 1
```

CASE 里的兜底三吞掉了新级别。直接按数字排会让零领先。两列顺序只有在业务优先级与编号大小同步时才会一致。

把新类别改成四，兜底规则碰巧符合数字顺序。只在尾部增加类别，测不到插入中间等级的影响。

新增类别时，把尚未映射的记录数单列出来。未知类别该拦截还是置顶取决于漏看的代价，不能靠碰巧分到的编号决定。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#orderby)
