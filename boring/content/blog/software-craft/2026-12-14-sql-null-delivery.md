---
title: "没有预计送达时间的订单，排在清晨之前合适吗？"
date: 2026-12-14
draft: true
description: "调度台按预计到达小时升序排队。有一单还没排车，时间为空。另两单分别在零时和八时送达。显式指定 NULLS LAST 可以把待定项放到最后。临时用零替代未知会让它和真正的午夜订单并列，排序就落到次要字段上。"
tldr: "显式指定 NULLS LAST 可以把待定项放到最后。临时用零替代未知会让它和真正的午夜订单并列，排序就落到次要字段上。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["缺失值靠后", "SQLite", "排序与取样"]
---

调度台按预计到达小时升序排队。有一单还没排车，时间为空。另两单分别在零时和八时送达。

显式指定 NULLS LAST 可以把待定项放到最后。临时用零替代未知会让它和真正的午夜订单并列，排序就落到次要字段上。

以下示例使用 SQLite 3.55.0。

```sql
WITH orders(id,h) AS (VALUES(1,NULL),(2,0),(3,8))
SELECT id,h,row_number() OVER(ORDER BY coalesce(h,0),id) AS filled
FROM orders ORDER BY h NULLS LAST,id;
```

```text
id | h | filled
2 | 0 | 2
3 | 8 | 3
1 | NULL | 1
```

给待定订单补上十点，两个排序一致。检查空值策略时要同时准备真正的零点订单。

如果页面只显示排好车的订单，直接按是否已排车过滤更清楚。未知排到最后适合仍需保留待办入口的列表。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#nullslast)
