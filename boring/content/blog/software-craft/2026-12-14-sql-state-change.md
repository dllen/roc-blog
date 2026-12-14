---
title: "机器从忙转闲再转忙，怎样算出两段忙碌？"
date: 2026-12-14
draft: true
description: "状态日志依次记录忙、忙、闲、忙。按状态分组只会得到一个忙碌组，维修人员却要追查两次启动。比较当前状态与前一行，变化时记一，没变记零。对标记累计求和，第四行虽然又是忙，却带着新的段号。两层查询分别计算变化和累计。"
tldr: "比较当前状态与前一行，变化时记一，没变记零。对标记累计求和，第四行虽然又是忙，却带着新的段号。两层查询分别计算变化和累计。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["变化批次", "SQLite", "窗口计算"]
---

状态日志依次记录忙、忙、闲、忙。按状态分组只会得到一个忙碌组，维修人员却要追查两次启动。

比较当前状态与前一行，变化时记一，没变记零。对标记累计求和，第四行虽然又是忙，却带着新的段号。两层查询分别计算变化和累计。

以下示例使用 SQLite 3.55.0。

```sql
WITH log(i,s) AS (VALUES(1,'B'),(2,'B'),(3,'I'),(4,'B')),
 flags AS (SELECT i,s,s IS NOT lag(s) OVER(ORDER BY i) AS changed FROM log)
SELECT i,s,sum(changed) OVER(ORDER BY i) AS run FROM flags ORDER BY i;
```

```text
i | s | run
1 | "B" | 1
2 | "B" | 1
3 | "I" | 2
4 | "B" | 3
```

把第三条闲改为忙，所有行都留在第一段。重复上报一次相同状态并不会制造一次启动。

首行借用了前方没有记录的空值。若状态本身也可为空，第一行要单独标为起点，并约定掉线是否截断一段工作。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
