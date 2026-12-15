---
title: "NOT IN 列表里多了一个 NULL，为什么结果变空了"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "查询“没有被屏蔽的用户”，写成 NOT IN 子查询往往很顺手。测试时有结果，某次屏蔽表多了一条空值，结果却突然空了。这里没有隐藏的字符串转换：SQL 的 NULL 表示未知，NOT IN 又需要排除整个集合，所以一个未知值足以改变判断结果。"
tldr: "NOT IN 的右侧包含 NULL 时，未匹配项可能变成 UNKNOWN；改用 NOT EXISTS 仍需决定左侧空值的业务含义。"
taxonomies:
  tags: ["数据库", "SQL NULL"]
keywords: ["SQL NULL", "数据库", "NOT IN 列表里多了一个 NULL"]
---

查询“没有被屏蔽的用户”，写成 NOT IN 子查询往往很顺手。测试时有结果，某次屏蔽表多了一条空值，结果却突然空了。这里没有隐藏的字符串转换：SQL 的 NULL 表示未知，NOT IN 又需要排除整个集合，所以一个未知值足以改变判断结果。

## 把表达式展开

考虑一个很小的表达式：`7 NOT IN (1, NULL)`。可以把它理解成“7 不等于 1，并且 7 不等于那个未知值”。前半句为 TRUE，后半句为 UNKNOWN，合起来仍为 UNKNOWN。WHERE 只留下判断为 TRUE 的行。

即使把 7 换成 1，也不会留下结果：`1 NOT IN (1, NULL)` 为 FALSE。于是当右侧集合包含 NULL 时，没有匹配的值遇到 UNKNOWN，有匹配的值遇到 FALSE，查询可能没有任何输出。[1]

注意“可能”的范围：上面的结论针对这个包含 NULL 的列表或实际返回 NULL 的子查询。空子查询、非空约束、额外条件都会改变前提，不能看到 NOT IN 就断言它必定有问题。

## 改用 NOT EXISTS 时，也要决定左侧空值

```sql
SELECT u.id
FROM users AS u
WHERE NOT EXISTS (
  SELECT 1 FROM blocked AS b WHERE b.user_id = u.id
);
```

这个表达式询问是否存在一行相等的屏蔽记录。右侧 NULL 不会匹配普通编号，也就不会污染对其他编号的判断。但如果 `u.id` 本身允许 NULL，相关条件也匹配不到它，NOT EXISTS 就可能把它保留下来。

如果业务要求空编号不参与结果，应再写 `u.id IS NOT NULL`，或者让模式本身保证编号非空。把 NOT IN 改成 NOT EXISTS 并不是一次无需思考的机械替换。

## 先定集合含义，再谈优化

另一种方案是在子查询里排除 NULL，同时明确定义左侧空值的处理。它是否更合适，要看数据约束和读者能否直接理解意图。不要通过把 NULL 替换成某个“特殊编号”来绕过三值逻辑，除非那个编号确实被模式永久保留。

上述 SQL 是用于解释逻辑的示例，具体的连接或反连接执行计划仍由目标数据库决定。先用“右侧含空值、左侧含空值、右侧为空”三类样本锁住语义，再比较性能。

参考资料：

[1] [MySQL 8.4：Working with NULL Values](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/working-with-null.html)
[2] [MySQL 8.4：Subqueries with ANY, IN, or SOME](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/any-in-some-subqueries.html)
