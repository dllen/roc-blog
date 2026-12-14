---
title: "公交线路绕回起点，递归查询什么时候停？"
date: 2026-12-14
draft: true
description: "站点一通往二，二又回到一，二还通往三。只想知道从一出发能到哪些站，起点也计入。递归结果只保留站号，用 UNION 拒绝已经得到的整行。第二次回到一时没有新行可加，三也没有后继，搜索自然结束。"
tldr: "递归结果只保留站号，用 UNION 拒绝已经得到的整行。第二次回到一时没有新行可加，三也没有后继，搜索自然结束。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["图可达", "SQLite", "递归与序列"]
---

站点一通往二，二又回到一，二还通往三。只想知道从一出发能到哪些站，起点也计入。

递归结果只保留站号，用 UNION 拒绝已经得到的整行。第二次回到一时没有新行可加，三也没有后继，搜索自然结束。

以下示例使用 SQLite 3.55.0。

```sql
WITH RECURSIVE edge(a,b) AS (VALUES(1,2),(2,1),(2,3)),
 reach(x) AS (VALUES(1) UNION SELECT b FROM reach JOIN edge ON x=a)
SELECT x FROM reach ORDER BY x;
```

```text
x
1
2
3
```

把二到三反向为三到二，三号站虽然还在边表里，起点一却到不了它。出现在网络中和可以到达是两个判断。

若结果里再添一个步数，同一站在不同步数下会变成不同的行。需要另外限制深度或记录已经访问的站，不能再靠整行去重保证收尾。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#recursivecte)
