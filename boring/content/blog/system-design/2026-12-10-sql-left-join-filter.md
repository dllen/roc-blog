---
title: "LEFT JOIN 加了筛选，为什么缺订单的用户也消失了"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "要列出所有用户，以及他们已经支付的订单，LEFT JOIN 通常是自然的选择。可是一旦把“已经支付”写进 WHERE，没有订单的用户也消失了。问题出在筛选所处的位置：连接时决定哪些订单算匹配，和连接结束后决定哪些结果行留下，回答的是两个不同的问题。"
tldr: "筛选已支付订单放在 ON，会保留没有合格订单的用户；放到 WHERE 可能过滤掉外连接补出的 NULL 行。"
taxonomies:
  tags: ["数据库", "SQL 连接"]
keywords: ["SQL 连接", "数据库", "LEFT JOIN 加了筛选"]
---

要列出所有用户，以及他们已经支付的订单，LEFT JOIN 通常是自然的选择。可是一旦把“已经支付”写进 WHERE，没有订单的用户也消失了。问题出在筛选所处的位置：连接时决定哪些订单算匹配，和连接结束后决定哪些结果行留下，回答的是两个不同的问题。

## 三个用户就能看出差别

设用户 A 没有订单，B 只有待支付订单，C 有一张已支付订单。以下查询希望保留三个人：

```sql
SELECT u.id, o.id AS order_id
FROM users AS u
LEFT JOIN orders AS o
  ON o.user_id = u.id AND o.state = 'paid';
```

在这组假设数据里，A、B 的订单列都补成 NULL，C 则匹配到订单。把 `o.state = 'paid'` 移到 WHERE，结果会只剩 C。因为 NULL 和字符串比较不会得到 TRUE，补出的行过不了结果筛选。Oracle 的 MySQL 8.4 手册把这类条件称为 null-rejected：它会排斥外连接产生的 NULL 行，并允许优化器把相应外连接简化为内连接。[1]

这不是优化器把用户弄丢了。即使没有那项优化，WHERE 的语义也已经排除了这些行。

## 补一个 OR IS NULL 仍可能不对

一种常见补救是把条件改成 `o.state = 'paid' OR o.id IS NULL`。它能保留没有订单的 A，却仍会丢掉 B。B 已经在按用户关联时匹配到待支付订单，订单编号不是 NULL；连接不会再额外补一行来满足愿望。

因此要先问清需求。“显示所有用户，仅展示已支付订单”适合把订单筛选放进 ON；“只显示有已支付订单的用户”则可以用内连接或 EXISTS。两者没有统一的优劣排序。

还有一个独立条件：用户有三张已支付订单，就会得到三行。把筛选移动到 ON 并不会自动完成按用户去重、聚合或选择最近订单。如果页面要求一人一行，那是另一层结果粒度设计。

## 用边界样本验收语义

修改连接条件时，至少分别查看无关联行、只有不合格关联行、多条合格关联行。只拿“恰好有一条已支付订单”的用户测试，两种 SQL 看上去完全相同。

这里的结果来自上述合成数据和 SQL 语义推演。涉及执行计划与性能时，还需要在目标版本、索引和实际数据分布上另查证据。

参考资料：

[1] [MySQL 8.4：Outer Join Simplification](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/outer-join-simplification.html)
[2] [MySQL 8.4：Working with NULL Values](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/working-with-null.html)
