---
title: "最后一次测量是七，为什么第一行的 LAST_VALUE 却是三？"
date: 2026-12-14
draft: true
description: "一台仪器连续报出三、九、七。质检表想让每次测量旁边都有本轮结束时的读数，以便比较偏差。按唯一序号排序时，默认窗口到当前行为止。第一行能看见的最后一个值就是三。把右边界放到整轮末尾，七才会出现在每一行。"
tldr: "按唯一序号排序时，默认窗口到当前行为止。第一行能看见的最后一个值就是三。把右边界放到整轮末尾，七才会出现在每一行。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["窗口终值", "SQLite", "窗口计算"]
---

一台仪器连续报出三、九、七。质检表想让每次测量旁边都有本轮结束时的读数，以便比较偏差。

按唯一序号排序时，默认窗口到当前行为止。第一行能看见的最后一个值就是三。把右边界放到整轮末尾，七才会出现在每一行。

以下示例使用 SQLite 3.55.0。

```sql
WITH sample(i,v) AS (VALUES(1,3),(2,9),(3,7))
SELECT i,last_value(v) OVER(ORDER BY i) AS so_far,
 last_value(v) OVER(ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS final FROM sample ORDER BY i;
```

```text
i | so_far | final
1 | 3 | 7
2 | 9 | 7
3 | 7 | 7
```

若最后一次读数缺失，完整窗口会把三行末值都写成 NULL。要找最后一次有效测量，需要重新定义候选范围。

线上看板若还在采集，整轮末尾只是当下已知的末尾。训练模型时把事后末值放进早期记录，会泄露未来信息。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
