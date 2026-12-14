---
title: "明明只有一件晚到，为什么 COUNT 报了三件？"
date: 2026-12-14
draft: true
description: "包裹与承诺时间相差负二、零和三分钟。正数表示迟到，零是准时。报表作者在计数函数里写了一个比较式。比较结果依次为零、零、一。三个值全都存在，所以 COUNT 收到三份输入。用 FILTER 把迟到条件施加在进入计数的行上，才只留下第三件。"
tldr: "比较结果依次为零、零、一。三个值全都存在，所以 COUNT 收到三份输入。用 FILTER 把迟到条件施加在进入计数的行上，才只留下第三件。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["条件计数", "SQLite", "报表分母"]
---

包裹与承诺时间相差负二、零和三分钟。正数表示迟到，零是准时。报表作者在计数函数里写了一个比较式。

比较结果依次为零、零、一。三个值全都存在，所以 COUNT 收到三份输入。用 FILTER 把迟到条件施加在进入计数的行上，才只留下第三件。

以下示例使用 SQLite 3.55.0。

```sql
WITH parcel(late) AS (VALUES(-2),(0),(3))
SELECT count(late>0) AS known,
 count(*) FILTER(WHERE late>0) AS delayed,sum(late>0) AS flags FROM parcel;
```

```text
known | delayed | flags
3 | 1 | 1
```

只留一件尚未签收的包裹，迟到数与已知数都为零，标志求和却为空。用迟到数做分子前要查还有多少结果未知。

如果改用布尔值求和，空批次的结果还要复查。没有包裹与有包裹但没有迟到，在业务上是否需要区分，会决定要不要补零。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#aggfilter)
