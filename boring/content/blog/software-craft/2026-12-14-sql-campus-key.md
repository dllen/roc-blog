---
title: "两个校区都有一班，成绩单怎么串班了？"
date: 2026-12-14
draft: true
description: "东西两个校区各有一个一班。花名册来自东校区，班级表包含两边。登记时老师只写了班号相同这个条件。编号一在两个校区都成立，学生便匹配了两位班主任。右列在匹配结果里再核对校区，只剩一个归属。"
tldr: "编号一在两个校区都成立，学生便匹配了两位班主任。右列在匹配结果里再核对校区，只剩一个归属。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["复合编号", "SQLite", "关联粒度"]
---

东西两个校区各有一个一班。花名册来自东校区，班级表包含两边。登记时老师只写了班号相同这个条件。

编号一在两个校区都成立，学生便匹配了两位班主任。右列在匹配结果里再核对校区，只剩一个归属。

以下示例使用 SQLite 3.55.0。

```sql
WITH pupil(site,c) AS (VALUES('E',1)),
 room(site,c) AS (VALUES('E',1),('W',1))
SELECT count(*) AS by_class,
 sum(p.site=r.site) AS by_both FROM pupil p JOIN room r USING(c);
```

```text
by_class | by_both
2 | 1
```

西校区改成二班，两列都只剩一次匹配。只在单校区样本里检查班号唯一性，容易把局部成立的条件带到全校。

查字典表是否唯一时，直接按打算用于连接的字段分组。若班号每学年重新编排，还得把学年放进检查范围。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#fromclause)
