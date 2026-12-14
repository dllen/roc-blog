---
title: "每周一发货，今天就是周一还要等七天吗？"
date: 2026-12-14
draft: true
description: "仓库接受两种预约，一种选择今天起最早的周一，另一种要求今天以后第一个周一。测试那天恰好是周一。weekday 1 会前进到周一，若已是周一就留在当天。严格要求未来日期时，把搜索起点移到明天，再找第一个周一。"
tldr: "weekday 1 会前进到周一，若已是周一就留在当天。严格要求未来日期时，把搜索起点移到明天，再找第一个周一。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["周期锚点", "SQLite", "时间边界"]
---

仓库接受两种预约，一种选择今天起最早的周一，另一种要求今天以后第一个周一。测试那天恰好是周一。

weekday 1 会前进到周一，若已是周一就留在当天。严格要求未来日期时，把搜索起点移到明天，再找第一个周一。

以下示例使用 SQLite 3.55.0。

```sql
WITH request(d) AS (VALUES('2026-12-14'))
SELECT date(d,'weekday 1') AS inclusive,
 date(d,'+1 day','weekday 1') AS future FROM request;
```

```text
inclusive | future
"2026-12-14" | "2026-12-21"
```

改到星期二预约，两种规则都会落到下周一。要测“含今天”三个字，必须让今天正好符合条件。

把七天加在匹配完成之后会让周二下单的人也多等一周。若有截单时刻，先用时分判断今天还能不能参加。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#wdmod)
