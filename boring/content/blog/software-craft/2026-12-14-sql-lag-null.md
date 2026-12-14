---
title: "上一条读数缺失，为什么 LAG 的默认值没补上？"
date: 2026-12-14
draft: true
description: "仪表三次上报，第一次为五，第二次掉线记空，第三次为九。希望没有上一条记录时显示负一。第一行确实找不到前一行，所以默认值生效。第三行找得到第二行，只是那一行的内容为空。外层 COALESCE 会把这两种情况都改写为负一。"
tldr: "第一行确实找不到前一行，所以默认值生效。第三行找得到第二行，只是那一行的内容为空。外层 COALESCE 会把这两种情况都改写为负一。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["相邻空值", "SQLite", "窗口计算"]
---

仪表三次上报，第一次为五，第二次掉线记空，第三次为九。希望没有上一条记录时显示负一。

以下示例使用 SQLite 3.55.0。

```sql
WITH sensor(i,v) AS (VALUES(1,5),(2,NULL),(3,9))
SELECT i,lag(v,1,-1) OVER(ORDER BY i) AS previous,
 coalesce(lag(v) OVER(ORDER BY i),-1) AS filled FROM sensor ORDER BY i;
```

```text
i | previous | filled
1 | -1 | -1
2 | 5 | 5
3 | NULL | -1
```

第一行确实找不到前一行，所以默认值生效。第三行找得到第二行，只是那一行的内容为空。外层 COALESCE 会把这两种情况都改写为负一。

把第二次读数改成零，第三行两列都显示零。默认值不该抹掉一条实测的零读数。

若要计算相邻有效读数的变化，在过滤掉缺测行后再算窗口，同时保留两个采样时刻。中间断了多久仍会影响变化速度。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
