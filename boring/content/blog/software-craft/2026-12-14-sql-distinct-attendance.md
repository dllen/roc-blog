---
title: "签到两次，能证明上过两门必修课吗？"
date: 2026-12-14
draft: true
description: "结业要求是甲乙两课都到。学生一在甲课签了两次，学生二各签一次，学生三只上甲课和选修课丙。把课程限定为甲乙以后，同一个学生组内的行数还会受重复签到影响。数不同课程才能得到已覆盖的要求数。第三人说明过滤也不能省掉。"
tldr: "把课程限定为甲乙以后，同一个学生组内的行数还会受重复签到影响。数不同课程才能得到已覆盖的要求数。第三人说明过滤也不能省掉。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["条件交集", "SQLite", "关联粒度"]
---

结业要求是甲乙两课都到。学生一在甲课签了两次，学生二各签一次，学生三只上甲课和选修课丙。

以下示例使用 SQLite 3.55.0。

```sql
WITH hit(id,c) AS (VALUES(1,'A'),(1,'A'),(2,'A'),(2,'B'),(3,'A'),(3,'C'))
SELECT id,count(*) AS visits,count(DISTINCT c) AS subjects
FROM hit WHERE c IN ('A','B') GROUP BY id ORDER BY id;
```

```text
id | visits | subjects
1 | 2 | 1
2 | 2 | 2
3 | 1 | 1
```

把课程限定为甲乙以后，同一个学生组内的行数还会受重复签到影响。数不同课程才能得到已覆盖的要求数。第三人说明过滤也不能省掉。

去掉课程范围过滤，学生三也会有两门不同课程。去重解决了重复打卡，解决不了课程资格。

如果课程名单会变，分母可以从当前必修清单中计算。还要约定零门必修时是否全员通过，签到表不会自动补出没来的人。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#count)
