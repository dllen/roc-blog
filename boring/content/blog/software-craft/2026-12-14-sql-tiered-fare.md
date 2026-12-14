---
title: "跨过十公里门槛，前十公里也要涨价吗？"
date: 2026-12-14
draft: true
description: "票价表规定前十公里每公里两元，后十公里每公里三元。乘客行驶十二公里。有人直接拿终点所在档的单价乘了全程。把全程与每个价格区间求重叠长度。第一段十公里，第二段两公里，合计二十六元。终点定价会算成三十六元，差额来自前十公里被重新定价。"
tldr: "把全程与每个价格区间求重叠长度。第一段十公里，第二段两公里，合计二十六元。终点定价会算成三十六元，差额来自前十公里被重新定价。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["分段票价", "SQLite", "递归与序列"]
---

票价表规定前十公里每公里两元，后十公里每公里三元。乘客行驶十二公里。有人直接拿终点所在档的单价乘了全程。

以下示例使用 SQLite 3.55.0。

```sql
WITH fare(lo,hi,p) AS (VALUES(0,10,2),(10,20,3)), trip(km) AS (VALUES(12)),
 part AS (SELECT p,max(0,min(km,hi)-lo) AS used FROM fare CROSS JOIN trip)
SELECT sum(used) AS covered,sum(used*p) AS amount FROM part;
```

```text
covered | amount
12 | 26
```

把全程与每个价格区间求重叠长度。第一段十公里，第二段两公里，合计二十六元。终点定价会算成三十六元，差额来自前十公里被重新定价。

把路程延长到二十二公里，查询只计到二十公里并返回五十元。缺了最后两公里的规则，这个数只能算部分票价。

若区间漏配，求和仍会返回一个看似合理的数字。把已覆盖的里程一起输出，核对是否等于行程，并独立检查档位是否重叠。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#min_scalar)
