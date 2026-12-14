---
title: "只有频数表，还能还原顾客等待时间的中位数吗？"
date: 2026-12-14
draft: true
description: "一分钟等候有一人，两分钟有八人，十分钟有两人。原始排队记录已经清掉，只剩这三个精确时长与各自人数。按时长从短到长累计人数，依次覆盖第一人、第二到第九人、第十到第十一人。第六个人落在两分钟这组，不需要把十一个人重新展开。"
tldr: "按时长从短到长累计人数，依次覆盖第一人、第二到第九人、第十到第十一人。第六个人落在两分钟这组，不需要把十一个人重新展开。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["带权中位", "SQLite", "排序与取样"]
---

一分钟等候有一人，两分钟有八人，十分钟有两人。原始排队记录已经清掉，只剩这三个精确时长与各自人数。

以下示例使用 SQLite 3.55.0。

```sql
WITH freq(t,n) AS (VALUES(1,1),(2,8),(10,2)),
 f AS (SELECT t,sum(n) OVER(ORDER BY t) AS upto,sum(n) OVER() AS total FROM freq)
SELECT t,upto,total FROM f WHERE upto>=(total+1)/2 ORDER BY t LIMIT 1;
```

```text
t | upto | total
2 | 9 | 11
```

按时长从短到长累计人数，依次覆盖第一人、第二到第九人、第十到第十一人。第六个人落在两分钟这组，不需要把十一个人重新展开。

把两分钟那组改成一人，四人中间的两位分别等了两分钟和十分钟。查询会报二，按通常的平均定义则是六。

查询选择靠前的中间位置。若总数为偶数且要求两个中间位置的平均值，还要查另一个位置。若保存的是区间，只能确定所在区间。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#aggwinfunc)
