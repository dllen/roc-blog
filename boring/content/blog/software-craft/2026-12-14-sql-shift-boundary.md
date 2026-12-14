---
title: "下午两点换班，整点交易算谁的？"
date: 2026-12-14
draft: true
description: "早班从八点到十四点，晚班从十四点到二十点。收银员在十四点整完成一单，按两个班次的开始和结束时间回填业绩。BETWEEN 把两个端点都算进来，交接时刻就落在两班里。改成包含起点、排除终点，交易只归刚开始的晚班。"
tldr: "BETWEEN 把两个端点都算进来，交接时刻就落在两班里。改成包含起点、排除终点，交易只归刚开始的晚班。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["时段交接", "SQLite", "关联粒度"]
---

早班从八点到十四点，晚班从十四点到二十点。收银员在十四点整完成一单，按两个班次的开始和结束时间回填业绩。

BETWEEN 把两个端点都算进来，交接时刻就落在两班里。改成包含起点、排除终点，交易只归刚开始的晚班。

以下示例使用 SQLite 3.55.0。

```sql
WITH shift(a,b) AS (VALUES(8,14),(14,20)), sale(t) AS (VALUES(14))
SELECT sum(t BETWEEN a AND b) AS closed,
 sum(t>=a AND t<b) AS half_open FROM shift CROSS JOIN sale;
```

```text
closed | half_open
2 | 1
```

让早班延到十五点，十四点就落在一段真正的重叠时间里。两种算法都会匹配两个班次。

若确实安排了半小时重叠交接，改边界仍会匹配两行。此时需要交易上的操作人，或明确的交接优先级。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#between)
