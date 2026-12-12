---
title: "SELECT FOR UPDATE 没查到行，究竟锁住了什么"
date: "2026-12-10"
description: "为了防止同一资源被重复占用，应用先执行 SELECT FOR UPDATE，查不到记录才插入。名字里有 UPDATE，容易让人以为连“尚不存在的行”也被锁住了。在 PostgreSQL 里，这个推理不成立：查询返回的行与代表业务空位的条件，必须分开理解。"
tldr: "PostgreSQL 的行锁针对返回行；空结果不能替代唯一约束或所有写入者共同遵守的协调协议。"
taxonomies: {"tags": ["数据库", "数据库锁"]}
keywords: ["数据库锁", "数据库", "SELECT FOR UPDATE 没查到行"]
draft: false
slug: "postgresql-for-update-empty-result"
extra:
  update_date: "2026-12-10"
aliases:
  - "/blog/postgresql-for-update-empty-result/"
---

为了防止同一资源被重复占用，应用先执行 SELECT FOR UPDATE，查不到记录才插入。名字里有 UPDATE，容易让人以为连“尚不存在的行”也被锁住了。在 PostgreSQL 里，这个推理不成立：查询返回的行与代表业务空位的条件，必须分开理解。

## 两个会话都可能查到空

假设占用表最初没有资源 R 的记录。会话 A 查询 R 并加 FOR UPDATE，结果为空；会话 B 做同样的查询，也得到空。两者随后都尝试插入，并没有一条已返回的资源行可以让它们通过行锁互相等待。

PostgreSQL 的应用一致性文档明确说明，SELECT FOR UPDATE 和 FOR SHARE 锁住的是返回的行。[2] 查询也可能持有表级锁，但这类锁不等于把这个业务条件下的空位独占了。不能从“有锁”直接跳到“没有并发插入”。

## 按不变量选约束

如果规则是“资源编号只能存在一条占用记录”，唯一约束能在存储端拦住重复插入。两个会话都查到空也没有关系，真正冲突由写入约束裁决；应用需要把冲突翻译成已被占用。

若规则涉及多行总额度，可以考虑锁定一条稳定存在的资源父记录，让所有参与方都遵守同一锁协议。锁父行只是协调机制，只有相关写入都经过它，才有预期效果。它也会引入串行等待，需要考虑锁顺序和事务时长。

可串行化隔离是另一种选择，但它可能通过终止一个事务来阻止异常，应用仍需处理重试。不能把“不会出现错误提交”误读成“两个请求都会成功”。

## 不要把一个引擎的结论套给另一个

这里特意限定 PostgreSQL。其他数据库和隔离级别可能采用不同的键范围或间隙锁规则。排查时需要确认引擎、隔离级别、索引和实际锁对象，而不是仅检查 SQL 是否写了 FOR UPDATE。

验收用例也应从空表开始安排两个并发会话。先插入一行再测试加锁，只能证明存在行上的行为，覆盖不到最容易误解的空结果路径。

参考资料：

[1] [PostgreSQL 17：Explicit Locking](https://www.postgresql.org/docs/17/explicit-locking.html)
[2] [PostgreSQL 17：Data Consistency Checks at the Application Level](https://www.postgresql.org/docs/17/applevel-consistency.html)
