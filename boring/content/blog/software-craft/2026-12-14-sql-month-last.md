---
title: "月报想取本月最后一天，少写一步为何变成下月？"
date: 2026-12-14
draft: true
description: "在三月三十一日运行月报。写法是推到下个月、退回月初、减一天。看起来就能得到三月底。三十一日加一个月已经越过四月底，落到五月。接着取月初再回退一天，自然拿到四月末。把当前日期先归到一号，就不会跨错月。"
tldr: "三十一日加一个月已经越过四月底，落到五月。接着取月初再回退一天，自然拿到四月末。把当前日期先归到一号，就不会跨错月。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["修饰顺序", "SQLite", "时间边界"]
---

在三月三十一日运行月报。写法是推到下个月、退回月初、减一天。看起来就能得到三月底。

以下示例使用 SQLite 3.55.0。

```sql
WITH report(d) AS (VALUES('2026-03-31'))
SELECT date(d,'+1 month') AS step_one,
 date(d,'+1 month','start of month','-1 day') AS late_reset,
 date(d,'start of month','+1 month','-1 day') AS month_end FROM report;
```

```text
step_one | late_reset | month_end
"2026-05-01" | "2026-04-30" | "2026-03-31"
```

三十一日加一个月已经越过四月底，落到五月。接着取月初再回退一天，自然拿到四月末。把当前日期先归到一号，就不会跨错月。

改在三月十五日执行，两条路径都能找到三月三十一日。只在月中跑过一次并不能证明月底也安全。

日期修饰符从左到右改变中间值。调试时单独输出第一步，比只检查最终日期更容易看出哪一步越界。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#dtmods)
