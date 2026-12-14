---
title: "闰日发的年卡，到底承诺了一年还是三百六十五天？"
date: 2026-12-14
draft: true
description: "年卡从二月二十九日开始。产品文案里同时出现“一年后续费”和“有效期三百六十五天”，客服需要知道两个日期是否相同。按日数前进，终点是次年二月二十八日。按日历增加一年，目标年份缺少闰日，默认顺延到三月一日。日期相减能看出多走了一天。"
tldr: "按日数前进，终点是次年二月二十八日。按日历增加一年，目标年份缺少闰日，默认顺延到三月一日。日期相减能看出多走了一天。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["闰年周年", "SQLite", "时间边界"]
---

年卡从二月二十九日开始。产品文案里同时出现“一年后续费”和“有效期三百六十五天”，客服需要知道两个日期是否相同。

以下示例使用 SQLite 3.55.0。

```sql
WITH pass(d) AS (VALUES('2024-02-29'))
SELECT date(d,'+365 days') AS fixed,date(d,'+1 year') AS anniversary,
 julianday(d,'+1 year')-julianday(d) AS days FROM pass;
```

```text
fixed | anniversary | days
"2025-02-28" | "2025-03-01" | 366.0
```

按日数前进，终点是次年二月二十八日。按日历增加一年，目标年份缺少闰日，默认顺延到三月一日。日期相减能看出多走了一天。

若从三月一日开始，两种算法恰好都落到次年三月一日。闰日已经在起点之前，不再改变这段时间的长度。

若承诺的是固定天数，直接保存起点和天数。若按周年续费，把闰日怎样处理写进规则，并检查到期当天是否仍可使用。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#dtambg)
