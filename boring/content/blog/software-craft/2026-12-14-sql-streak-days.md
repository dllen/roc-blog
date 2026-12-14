---
title: "同一天打卡两次，连续天数怎么算？"
date: 2026-12-14
draft: true
description: "打卡流水是第一天、第二天、第二天和第四天。活动要求按连续自然日发奖，同一天重复记录只能贡献一天。将日期去重并排序，给它们编一、二、三号。日期减序号得到零、零、一。连续走一天，两个数一起加一，差值不动。遇到缺口才会切到下一段。"
tldr: "将日期去重并排序，给它们编一、二、三号。日期减序号得到零、零、一。连续走一天，两个数一起加一，差值不动。遇到缺口才会切到下一段。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["连续天数", "SQLite", "递归与序列"]
---

打卡流水是第一天、第二天、第二天和第四天。活动要求按连续自然日发奖，同一天重复记录只能贡献一天。

将日期去重并排序，给它们编一、二、三号。日期减序号得到零、零、一。连续走一天，两个数一起加一，差值不动。遇到缺口才会切到下一段。

以下示例使用 SQLite 3.55.0。

```sql
WITH log(d) AS (VALUES(1),(2),(2),(4)),
 days AS (SELECT DISTINCT d FROM log),
 streak AS (SELECT d,d-row_number() OVER(ORDER BY d) AS g FROM days)
SELECT min(d) AS start_day,max(d) AS end_day,count(*) AS days FROM streak GROUP BY g ORDER BY start_day;
```

```text
start_day | end_day | days
1 | 2 | 2
4 | 4 | 1
```

把第四天改为第三天，两段就合为一段三天。第二天的重复扫码始终没增加一天。

若允许请假不断签，应把自然日号换成应出勤日的连续编号。月底跨到下月时，也不能只取日期里的日字段相减。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
