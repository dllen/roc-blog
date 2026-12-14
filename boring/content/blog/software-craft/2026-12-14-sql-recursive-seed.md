---
title: "起点晚于终点，递归日历怎么还多出一天？"
date: 2026-12-14
draft: true
description: "生成从五号到三号的日期列表。界面希望选反区间时返回空表，递归条件已经写着当前日期小于结束日期。条件只管是否继续生成下一行。起点五号被无条件塞了进去，随后马上停止。把区间合法性也放到起始查询中，才能连第一行一起挡住。"
tldr: "条件只管是否继续生成下一行。起点五号被无条件塞了进去，随后马上停止。把区间合法性也放到起始查询中，才能连第一行一起挡住。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["递归终止", "SQLite", "递归与序列"]
---

生成从五号到三号的日期列表。界面希望选反区间时返回空表，递归条件已经写着当前日期小于结束日期。

以下示例使用 SQLite 3.55.0。

```sql
WITH RECURSIVE bounds(a,b) AS (VALUES(5,3)),
 raw(i) AS (SELECT a FROM bounds UNION ALL SELECT i+1 FROM raw,bounds WHERE i<b),
 safe(i) AS (SELECT a FROM bounds WHERE a<=b UNION ALL SELECT i+1 FROM safe,bounds WHERE i<b)
SELECT (SELECT count(*) FROM raw) AS seeded,(SELECT count(*) FROM safe) AS guarded;
```

```text
seeded | guarded
1 | 0
```

条件只管是否继续生成下一行。起点五号被无条件塞了进去，随后马上停止。把区间合法性也放到起始查询中，才能连第一行一起挡住。

把起点改成三号，两个计数都应当为一。若修复时把起点条件也写成严格小于，会意外吞掉单日查询。

还要覆盖只选一天的情况。闭区间允许起点等于终点，起始条件应允许相等，递推条件却必须在相等时停下。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#recursivecte)
