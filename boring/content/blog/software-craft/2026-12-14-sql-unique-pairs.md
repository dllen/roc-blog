---
title: "四个人两两交流一次，为什么配对表给出十六行？"
date: 2026-12-14
draft: true
description: "读书会准备给每两个人排一次交流。名单里有四个不同编号，用同一张名单左右各取一次，得到所有可能的配对。对角线四组是自己见自己。去掉以后，甲见乙和乙见甲各占一行。只保留左边编号更小的组合，每对就只出现一次。"
tldr: "对角线四组是自己见自己。去掉以后，甲见乙和乙见甲各占一行。只保留左边编号更小的组合，每对就只出现一次。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["自配对", "SQLite", "关联粒度"]
---

读书会准备给每两个人排一次交流。名单里有四个不同编号，用同一张名单左右各取一次，得到所有可能的配对。

以下示例使用 SQLite 3.55.0。

```sql
WITH person(id) AS (VALUES(1),(2),(3),(4))
SELECT count(*) AS all_pairs,sum(a.id<>b.id) AS directed,
 sum(a.id<b.id) AS meetings FROM person a CROSS JOIN person b;
```

```text
all_pairs | directed | meetings
16 | 12 | 6
```

对角线四组是自己见自己。去掉以后，甲见乙和乙见甲各占一行。只保留左边编号更小的组合，每对就只出现一次。

把四号误录成另一个三号，十六行依旧存在，小于条件却只留下五行。真按三个独立的人计数，应该只有三对。

若改成轮流做面试官，交换方向会改变角色，十二组都有价值。若名单本身有重复编号，大小比较也挡不住重复的组合。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#crossjoin)
