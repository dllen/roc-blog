---
title: "日报缺了两天，折线该断开还是落到零？"
date: 2026-12-14
draft: true
description: "一周里的前四天只有第一天和第四天留下销量。第四天明确报零，另外两天连行都没有。运营希望横轴上的四天一个不少。递归查询从一开始，每次加一，直到生成第四天。让这条日期序列去找实际日报，第二天和第三天会留下空值，第四天保留真实的零。"
tldr: "递归查询从一开始，每次加一，直到生成第四天。让这条日期序列去找实际日报，第二天和第三天会留下空值，第四天保留真实的零。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["日期补齐", "SQLite", "递归与序列"]
---

一周里的前四天只有第一天和第四天留下销量。第四天明确报零，另外两天连行都没有。运营希望横轴上的四天一个不少。

以下示例使用 SQLite 3.55.0。

```sql
WITH RECURSIVE days(d) AS (VALUES(1) UNION ALL SELECT d+1 FROM days WHERE d<4),
 sale(d,n) AS (VALUES(1,6),(4,0))
SELECT days.d,n,coalesce(n,0) AS filled FROM days LEFT JOIN sale USING(d) ORDER BY days.d;
```

```text
d | n | filled
1 | 6 | 6
2 | NULL | 0
3 | NULL | 0
4 | 0 | 0
```

递归查询从一开始，每次加一，直到生成第四天。让这条日期序列去找实际日报，第二天和第三天会留下空值，第四天保留真实的零。

若把那条零销量报告从第四天挪到第二天，补零显示整列不变，真正缺报的日期已经改变。

要补的是日期还是销量，得分两步决定。若营业系统确认当天休息，可以把休息日置零。还在等待上传的那天应留出缺口。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#recursivecte)
