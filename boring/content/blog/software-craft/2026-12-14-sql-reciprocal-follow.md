---
title: "同一个人点了两次关注，算互关吗？"
date: 2026-12-14
draft: true
description: "一号两次关注二号，二号回关一次。三号两次关注四号，没有回关。要找出真正双向的关系，每对只展示一次。限定左侧编号较小可以固定展示方向。EXISTS 只查反向记录是否存在，不会因为对方重复点击而复制行。外层 DISTINCT 还要去掉正向的重复。"
tldr: "限定左侧编号较小可以固定展示方向。EXISTS 只查反向记录是否存在，不会因为对方重复点击而复制行。外层 DISTINCT 还要去掉正向的重复。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["双向好友", "SQLite", "关联粒度"]
---

一号两次关注二号，二号回关一次。三号两次关注四号，没有回关。要找出真正双向的关系，每对只展示一次。

以下示例使用 SQLite 3.55.0。

```sql
WITH follow(a,b) AS (VALUES(1,2),(1,2),(2,1),(3,4),(3,4))
SELECT DISTINCT a,b FROM follow f WHERE a<b
AND EXISTS(SELECT 1 FROM follow g WHERE g.a=f.b AND g.b=f.a)
ORDER BY a,b;
```

```text
a | b
1 | 2
```

限定左侧编号较小可以固定展示方向。EXISTS 只查反向记录是否存在，不会因为对方重复点击而复制行。外层 DISTINCT 还要去掉正向的重复。

把回关从二号对一号改成四号对三号，入选的会变成三与四。正向点击两次的事实没有变化。

如果记录里还包括取消关注，曾经各点过一次已经不够。需要先还原每个方向当前的状态，才能套用这个检查。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#distinct)
