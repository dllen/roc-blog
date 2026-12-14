---
title: "最近三笔和最近三分钟，哪一种能抓住突发？"
date: 2026-12-14
draft: true
description: "一分钟内连续三笔各一元，十分钟后又出现十元一笔。检测规则只关注过去三分钟内的金额，时间用秒表示。ROWS 往前看两行，十元那一笔仍带上两个过时的一元。RANGE 用排序值的距离限制范围，十分钟的空档会让旧记录全部退出。"
tldr: "ROWS 往前看两行，十元那一笔仍带上两个过时的一元。RANGE 用排序值的距离限制范围，十分钟的空档会让旧记录全部退出。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["历时窗口", "SQLite", "窗口计算"]
---

一分钟内连续三笔各一元，十分钟后又出现十元一笔。检测规则只关注过去三分钟内的金额，时间用秒表示。

ROWS 往前看两行，十元那一笔仍带上两个过时的一元。RANGE 用排序值的距离限制范围，十分钟的空档会让旧记录全部退出。

以下示例使用 SQLite 3.55.0。

```sql
WITH sale(t,n) AS (VALUES(0,1),(1,1),(2,1),(602,10))
SELECT t,sum(n) OVER(ORDER BY t ROWS 2 PRECEDING) AS last_three,
 sum(n) OVER(ORDER BY t RANGE 180 PRECEDING) AS three_minutes FROM sale ORDER BY t;
```

```text
t | last_three | three_minutes
0 | 1 | 1
1 | 2 | 2
2 | 3 | 3
602 | 12 | 10
```

将最后一笔提前到第 182 秒。第 2 秒恰好落在窗口左端，金额合计十一元。第 1 秒的那笔已排除。

窗口左端点恰好相差一百八十秒也会被包含。业务若要求严格小于三分钟，整数秒可以改成一百七十九，毫秒数据要按实际精度重算。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#frametype)
