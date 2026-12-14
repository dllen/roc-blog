---
title: "把旅途站点拼成一行，排序写在哪儿才有用？"
date: 2026-12-14
draft: true
description: "车票按站序记录一段旅程，存入的行依次是终点、起点、中转站。页面要显示线路，还要能反向展示返程。两次拼接都只输出一行。外层 ORDER BY 即便生效也只会排列结果行。分别在聚合函数里指定站序方向，去程和返程就能同时生成。"
tldr: "两次拼接都只输出一行。外层 ORDER BY 即便生效也只会排列结果行。分别在聚合函数里指定站序方向，去程和返程就能同时生成。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["排序拼接", "SQLite", "排序与取样"]
---

车票按站序记录一段旅程，存入的行依次是终点、起点、中转站。页面要显示线路，还要能反向展示返程。

以下示例使用 SQLite 3.55.0。

```sql
WITH trip(seq,stop) AS (VALUES(3,'C'),(1,'A'),(2,'B'))
SELECT group_concat(stop,'-' ORDER BY seq) AS outward,
 group_concat(stop,'-' ORDER BY seq DESC) AS inbound FROM trip;
```

```text
outward | inbound
"A-B-C" | "C-B-A"
```

两次拼接都只输出一行。外层 ORDER BY 即便生效也只会排列结果行。分别在聚合函数里指定站序方向，去程和返程就能同时生成。

若终点也叫 A，正反两条线都会显示 A-B-A。检验方向时要找一条不对称路线。

若列车绕一圈回到原站，站名相同也要保留两次。若同一个站序有多行记录，应先弄清它们是换乘提示还是重复录入。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#aggorderby)
