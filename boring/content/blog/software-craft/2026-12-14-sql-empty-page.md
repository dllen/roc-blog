---
title: "最后一页空了，为什么连记录总数也看不见？"
date: 2026-12-14
draft: true
description: "搜索匹配三条记录，每页两条。接口想随每一行一起带回匹配总数，用户却直接点到了第三页。窗口计数给每个候选附上三，偏移四条以后没有行可携带这个数。演示把页结果包在外层，分别展示页内行数、能读到的总数以及单独计数。"
tldr: "窗口计数给每个候选附上三，偏移四条以后没有行可携带这个数。演示把页结果包在外层，分别展示页内行数、能读到的总数以及单独计数。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["随页汇总", "SQLite", "排序与取样"]
---

搜索匹配三条记录，每页两条。接口想随每一行一起带回匹配总数，用户却直接点到了第三页。

窗口计数给每个候选附上三，偏移四条以后没有行可携带这个数。演示把页结果包在外层，分别展示页内行数、能读到的总数以及单独计数。

以下示例使用 SQLite 3.55.0。

```sql
WITH hit(id) AS (VALUES(1),(2),(3)),
 page AS (SELECT id,count(*) OVER() AS n FROM hit ORDER BY id LIMIT 2 OFFSET 4)
SELECT count(*) AS returned,max(n) AS attached,(SELECT count(*) FROM hit) AS total FROM page;
```

```text
returned | attached | total
0 | NULL | 3
```

把偏移量从四降到二，最后一条记录能带回总数三。空页是这里唯一没有载体的情况。

如果接口总要返回总量，就给总数独立的位置。若只需要判断是否还有下一页，多取一条就能省掉完整计数的要求。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#aggwinfunc)
