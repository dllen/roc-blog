---
title: "环比里的昨天，怎么跳到了上周五？"
date: 2026-12-14
draft: true
description: "用连续日号表示日期。周五是第五天，周一是第八天。店铺只在营业日上传销售额，周末没有行。按日期排序再向前移一行，周一会找到周五。用当前日期减一去找，周一却没有对应值。两种写法分别适合比较上一营业日和上一自然日。"
tldr: "按日期排序再向前移一行，周一会找到周五。用当前日期减一去找，周一却没有对应值。两种写法分别适合比较上一营业日和上一自然日。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["前日差值", "SQLite", "窗口计算"]
---

用连续日号表示日期。周五是第五天，周一是第八天。店铺只在营业日上传销售额，周末没有行。

以下示例使用 SQLite 3.55.0。

```sql
WITH sale(d,n) AS (VALUES(5,80),(8,120))
SELECT a.d,lag(a.n) OVER(ORDER BY a.d) AS prev_record,
 (SELECT b.n FROM sale b WHERE b.d=a.d-1) AS yesterday FROM sale a ORDER BY a.d;
```

```text
d | prev_record | yesterday
5 | NULL | NULL
8 | 80 | NULL
```

按日期排序再向前移一行，周一会找到周五。用当前日期减一去找，周一却没有对应值。两种写法分别适合比较上一营业日和上一自然日。

把周五记录移到周日，周一的两列都能找到八十。日期连续时最难看出这两种环比的区别。

周末休业可以按约定补零。若是系统漏报，补零会把周一的增长夸大。核对缺口原因以后再决定环比的分母。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
