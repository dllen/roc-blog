---
title: "盘点合计为零，能证明仓库空了吗？"
date: 2026-12-14
draft: true
description: "货架传感器只发来了两条缺失读数。库管看到库存合计为零，想把仓库标记成已清空。把原始行数、可用读数和两个合计一起放出来。total 在没有有效输入时给出浮点零，sum 留下空值。前两列还说明设备确实发了两条记录。"
tldr: "把原始行数、可用读数和两个合计一起放出来。total 在没有有效输入时给出浮点零，sum 留下空值。前两列还说明设备确实发了两条记录。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["空仓合计", "SQLite", "报表分母"]
---

货架传感器只发来了两条缺失读数。库管看到库存合计为零，想把仓库标记成已清空。

把原始行数、可用读数和两个合计一起放出来。total 在没有有效输入时给出浮点零，sum 留下空值。前两列还说明设备确实发了两条记录。

以下示例使用 SQLite 3.55.0。

```sql
WITH shelf(n) AS (VALUES(NULL),(NULL))
SELECT count(*) AS reports,count(n) AS measured,
       sum(n) AS inventory,total(n) AS display FROM shelf;
```

```text
reports | measured | inventory | display
2 | 0 | NULL | 0.0
```

让第一台设备报零，inventory 从 NULL 变成 0，display 仍然显示 0.0。可用读数现在只有一条。

即使某个货架明确报零，也只能证明那个货架测过。清仓确认需要拿应盘货架清单核对覆盖范围，不能让缺测随着一次求和消失。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#sumunc)
