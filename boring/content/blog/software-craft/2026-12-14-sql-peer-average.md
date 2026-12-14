---
title: "跟同事比较产量，要把自己的成绩拿掉吗？"
date: 2026-12-14
draft: true
description: "三个人今天分别做了十、十、四十件。组长想给每人展示其他两人的平均产量，让大家能看出自己和同伴的距离。全组均值是二十。四十件的那位和另外两人相比，基准实际只有十。排除当前行只拿掉本人，另一位也做了十件的同事仍算在内。"
tldr: "全组均值是二十。四十件的那位和另外两人相比，基准实际只有十。排除当前行只拿掉本人，另一位也做了十件的同事仍算在内。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["排除自身", "SQLite", "窗口计算"]
---

三个人今天分别做了十、十、四十件。组长想给每人展示其他两人的平均产量，让大家能看出自己和同伴的距离。

以下示例使用 SQLite 3.55.0。

```sql
WITH team(id,n) AS (VALUES(1,10),(2,10),(3,40))
SELECT id,avg(n) OVER() AS everyone,
 avg(n) OVER(ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW) AS peers FROM team ORDER BY id;
```

```text
id | everyone | peers
1 | 20.0 | 25.0
2 | 20.0 | 25.0
3 | 20.0 | 10.0
```

全组均值是二十。四十件的那位和另外两人相比，基准实际只有十。排除当前行只拿掉本人，另一位也做了十件的同事仍算在内。

把小组缩到一个人，全组均值仍是十，同伴均值却为空。这个空值保留了比较对象缺席的信息。

只剩一个人的小组会得到空均值。显示“暂无同伴”比补成零更贴合这项比较的含义。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#wexcls)
