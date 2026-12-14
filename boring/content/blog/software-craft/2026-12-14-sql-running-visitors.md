---
title: "访客来了又来，实时累计人数怎样只涨一次？"
date: 2026-12-14
draft: true
description: "检票口依次读到甲、乙、甲、丙四张票面记录。第三次是甲临时出门后返回。现场既想看入场次数，又想知道来过多少人。在每个访客自己的记录里按时间编号。只有第一条给总人数贡献一，把这列沿整条入场序列相加，甲回来时累计人数就停在二。"
tldr: "在每个访客自己的记录里按时间编号。只有第一条给总人数贡献一，把这列沿整条入场序列相加，甲回来时累计人数就停在二。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["运行去重", "SQLite", "窗口计算"]
---

检票口依次读到甲、乙、甲、丙四张票面记录。第三次是甲临时出门后返回。现场既想看入场次数，又想知道来过多少人。

以下示例使用 SQLite 3.55.0。

```sql
WITH gate(t,u) AS (VALUES(1,'A'),(2,'B'),(3,'A'),(4,'C')),
 seq AS (SELECT t,u,row_number() OVER(PARTITION BY u ORDER BY t) AS i FROM gate)
SELECT t,u,sum(i=1) OVER(ORDER BY t) AS reached FROM seq ORDER BY t;
```

```text
t | u | reached
1 | "A" | 1
2 | "B" | 2
3 | "A" | 2
4 | "C" | 3
```

在每个访客自己的记录里按时间编号。只有第一条给总人数贡献一，把这列沿整条入场序列相加，甲回来时累计人数就停在二。

第三次改为丙首次入场，总人数会提前一行达到三。最后总量没变，看最终报表查不出丙何时进门。

这个数不会因离场而减少。若消防看板要的是此刻在场的人，还得处理离场事件以及重复扫码。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
