---
title: "地址从空白改成有值，变更清单为何没记下来？"
date: 2026-12-14
draft: true
description: "三条客户资料分别从未知改成一、从二改成三、从未知保持未知。同步任务只想发出真正改变过的字段。普通不等式遇到未知会给出 NULL，过滤只留下二变三。IS NOT 把一边有值另一边没有也视为不同，两边都空则判为没变。"
tldr: "普通不等式遇到未知会给出 NULL，过滤只留下二变三。IS NOT 把一边有值另一边没有也视为不同，两边都空则判为没变。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["空值变更", "SQLite", "集合与缺失"]
---

三条客户资料分别从未知改成一、从二改成三、从未知保持未知。同步任务只想发出真正改变过的字段。

以下示例使用 SQLite 3.55.0。

```sql
WITH edit(a,b) AS (VALUES(NULL,1),(2,3),(NULL,NULL))
SELECT count(*) FILTER(WHERE a<>b) AS ordinary,
 count(*) FILTER(WHERE a IS NOT b) AS changed FROM edit;
```

```text
ordinary | changed
1 | 2
```

普通不等式遇到未知会给出 NULL，过滤只留下二变三。IS NOT 把一边有值另一边没有也视为不同，两边都空则判为没变。

把二改三换成二改空，普通不等式一个变化也抓不到。IS NOT 仍能识别一次填入和一次清空。

这里把空值解释为已知的未填写状态。若空值表示上游这次没有提供字段，用它清空旧资料就危险了，需要另外传递字段是否出现。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#isisnot)
