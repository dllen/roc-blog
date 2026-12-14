---
title: "同一分钟入账两笔，第一笔余额就跳到了第二笔？"
date: 2026-12-14
draft: true
description: "第九分钟进账十元和二十元，第十分钟再进五元。对账单要还原每笔之后的余额，监控图只需要每分钟结束时的余额。只按分钟排序的默认累计窗口会把同分钟的伙伴行一起算进来。分钟合计里的三十在两行上重复。按流水号补全顺序并用 ROWS 逐行累加，才会经过十元这个状态。"
tldr: "只按分钟排序的默认累计窗口会把同分钟的伙伴行一起算进来。分钟合计里的三十在两行上重复。按流水号补全顺序并用 ROWS 逐行累加，才会经过十元这个状态。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["同刻累计", "SQLite", "窗口计算"]
---

第九分钟进账十元和二十元，第十分钟再进五元。对账单要还原每笔之后的余额，监控图只需要每分钟结束时的余额。

以下示例使用 SQLite 3.55.0。

```sql
WITH flow(t,id,n) AS (VALUES(9,1,10),(9,2,20),(10,3,5))
SELECT id,sum(n) OVER(ORDER BY t) AS minute_end,
 sum(n) OVER(ORDER BY t,id ROWS UNBOUNDED PRECEDING) AS balance FROM flow ORDER BY id;
```

```text
id | minute_end | balance
1 | 30 | 10
2 | 30 | 30
3 | 35 | 35
```

只按分钟排序的默认累计窗口会把同分钟的伙伴行一起算进来。分钟合计里的三十在两行上重复。按流水号补全顺序并用 ROWS 逐行累加，才会经过十元这个状态。

第二笔改到第十分钟，第一笔余额就回到十。重复的分钟末余额也随之移到后两笔。

若流水号只代表接收先后，还原的是接收顺序。要还原记账过程，需要真实的记账次序。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#framespec)
