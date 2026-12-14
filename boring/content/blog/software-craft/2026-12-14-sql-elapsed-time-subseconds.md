---
title: "计时器只走了两百毫秒，日志为何显示一秒？"
date: 2026-12-14
draft: true
description: "请求在某秒的九百毫秒处开始，到下一秒的一百毫秒处结束。有人把起止时间各转成整数秒，然后相减。两端各自丢掉小数，差值只剩跨过多少个整秒刻度。保留亚秒部分做差，再把差换成毫秒并取整，才能看见实际经过的两百毫秒。"
tldr: "两端各自丢掉小数，差值只剩跨过多少个整秒刻度。保留亚秒部分做差，再把差换成毫秒并取整，才能看见实际经过的两百毫秒。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["整秒精度", "SQLite", "时间边界"]
---

请求在某秒的九百毫秒处开始，到下一秒的一百毫秒处结束。有人把起止时间各转成整数秒，然后相减。

以下示例使用 SQLite 3.55.0。

```sql
WITH span(a,b) AS (VALUES('2026-01-01 00:00:00.900','2026-01-01 00:00:01.100'))
SELECT unixepoch(b)-unixepoch(a) AS ticks,
 round((unixepoch(b,'subsec')-unixepoch(a,'subsec'))*1000) AS ms FROM span;
```

```text
ticks | ms
1 | 200.0
```

两端各自丢掉小数，差值只剩跨过多少个整秒刻度。保留亚秒部分做差，再把差换成毫秒并取整，才能看见实际经过的两百毫秒。

把起止改成同一秒的五百和七百毫秒，仍是两百毫秒。整秒差却从一变成零。

若只保存了两个整数秒，无法事后恢复精确耗时。检查延迟指标时，用相同时长的请求分别跨过和避开秒边界。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#subsec)
