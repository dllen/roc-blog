---
title: "两个中转站都能到终点，到底有几个目的地？"
date: 2026-12-14
draft: true
description: "从一号站可分别到二号、三号，两条线路再汇合到四号。规划器既要知道换乘方案数，也要知道可达终点数。用 UNION ALL 延伸，每条路径都保留一行。走满两步，四号出现两次。按终点去重只剩一个。若把中间的合并改成去重，两条方案就可能过早合成一条。"
tldr: "用 UNION ALL 延伸，每条路径都保留一行。走满两步，四号出现两次。按终点去重只剩一个。若把中间的合并改成去重，两条方案就可能过早合成一条。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["路径多重", "SQLite", "递归与序列"]
---

从一号站可分别到二号、三号，两条线路再汇合到四号。规划器既要知道换乘方案数，也要知道可达终点数。

以下示例使用 SQLite 3.55.0。

```sql
WITH RECURSIVE edge(a,b) AS (VALUES(1,2),(1,3),(2,4),(3,4)),
 walk(x,n) AS (VALUES(1,0) UNION ALL SELECT b,n+1 FROM walk JOIN edge ON x=a WHERE n<2)
SELECT count(*) AS paths,count(DISTINCT x) AS ends FROM walk WHERE n=2;
```

```text
paths | ends
2 | 1
```

用 UNION ALL 延伸，每条路径都保留一行。走满两步，四号出现两次。按终点去重只剩一个。若把中间的合并改成去重，两条方案就可能过早合成一条。

把三号站的下站换成五号，仍有两条路线，终点却分成了两个。只看路线总数发现不了目的地的变化。

固定步数限制了搜索规模，却不保证路线不重复经过车站。查简单路径还要记录访问历史，并过滤重复站点。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#recursivecte)
