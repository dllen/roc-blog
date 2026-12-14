---
title: "给课程表加上签到记录，平均学费怎么变了？"
date: 2026-12-14
draft: true
description: "甲课收费一百，乙课收费三百。两门课都开了，签到表里甲出现一次，乙出现三次。想给课程目录展示平均定价。关联后的四行里，三百出现了三次。此时 SQL 算的是每次签到对应的课程定价。目录里的两门课各算一次，平均才是二百。"
tldr: "关联后的四行里，三百出现了三次。此时 SQL 算的是每次签到对应的课程定价。目录里的两门课各算一次，平均才是二百。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["连接后均值", "SQLite", "报表分母"]
---

甲课收费一百，乙课收费三百。两门课都开了，签到表里甲出现一次，乙出现三次。想给课程目录展示平均定价。

关联后的四行里，三百出现了三次。此时 SQL 算的是每次签到对应的课程定价。目录里的两门课各算一次，平均才是二百。

以下示例使用 SQLite 3.55.0。

```sql
WITH course(id,price) AS (VALUES(1,100),(2,300)),
 sign(id) AS (VALUES(1),(2),(2),(2))
SELECT avg(price) AS per_sign,
 (SELECT avg(price) FROM course) AS catalog FROM course JOIN sign USING(id);
```

```text
per_sign | catalog
250.0 | 200.0
```

如果只剩乙课有人来，签到均价会到三百元，目录价仍是二百元。取消一场课和没人签到要分开记录。

若只想纳入有签到的课程，可以用 EXISTS 检查是否存在记录。还要留意零人到课的课程是否应留在定价样本里。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#fromclause)
