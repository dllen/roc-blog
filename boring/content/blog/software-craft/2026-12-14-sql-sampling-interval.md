---
title: "温度计连报两次高温，屋里真的大半天都热吗？"
date: 2026-12-14
draft: true
description: "观察十分钟。前八分钟读数二十度，随后两分钟升到三十度。传感器在高温时提高采样频率，最后两分钟分别记录一次。直接平均给高温两票，按持续时间算只给它两分钟。把每次读数乘以它能代表的分钟数，求和以后除以十，得到这段时间的平均温度。"
tldr: "直接平均给高温两票，按持续时间算只给它两分钟。把每次读数乘以它能代表的分钟数，求和以后除以十，得到这段时间的平均温度。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["采样权重", "SQLite", "报表分母"]
---

观察十分钟。前八分钟读数二十度，随后两分钟升到三十度。传感器在高温时提高采样频率，最后两分钟分别记录一次。

以下示例使用 SQLite 3.55.0。

```sql
WITH sensor(temp,mins) AS (VALUES(20,8),(30,1),(30,1))
SELECT avg(temp) AS by_sample,
 1.0*sum(temp*mins)/sum(mins) AS by_time FROM sensor;
```

```text
by_sample | by_time
26.666666666666668 | 22.0
```

直接平均给高温两票，按持续时间算只给它两分钟。把每次读数乘以它能代表的分钟数，求和以后除以十，得到这段时间的平均温度。

把第一段也缩成一分钟，三个采样点的时间权重一样，两种平均值才会重合。

这种估法把读数看作一段时间内保持不变。若中间有八分钟断线，不能凭最后一次上报就认定整个缺口都保持二十度。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#avg)
