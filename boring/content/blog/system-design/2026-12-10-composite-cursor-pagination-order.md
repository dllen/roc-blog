---
title: "游标只记时间，为什么仍会漏掉下一页"
date: "2026-12-10"
description: "游标分页改掉了大偏移量，却仍可能在同一秒的多条记录之间漏行。用一个五行数据集说明时间游标缺少什么，再给出带唯一后缀的排序与续页条件，并区分固定结果集的正确遍历、排序键更新和跨请求快照，避免把一种查询方式当成一致性保证。"
tldr: "排序键有重复时，游标必须携带完整且唯一的排序元组；严格续页只解决固定集合的边界，可变排序键与跨请求快照仍需单独设计。"
taxonomies:
  tags: ["MySQL", "数据库", "分页"]
keywords: ["复合游标", "确定性排序", "keyset pagination", "可变排序键"]
draft: false
slug: "composite-cursor-pagination-order"
extra:
  update_date: "2026-12-10"
aliases:
  - "/blog/composite-cursor-pagination-order/"
---

游标分页只记“上一页最后一条的时间”，很容易丢掉同一时间的其他记录。假设按时间倒序，每页两条，数据依次为：

| 时间 | ID |
|---|---|
| 100 | 5 |
| 100 | 4 |
| 100 | 3 |
| 99 | 2 |
| 98 | 1 |

第一页返回 ID 5 和 4。下一页用 `time < 100`，会直接从 ID 2 开始；ID 3 没有机会出现。改成 `time <= 100` 又可能重新读到第一页。这里用整数代替时间，只是为了看清比较关系。

MySQL 的 LIMIT 与 ORDER BY 文档明确允许排序列同值的记录以任意顺序返回。要把这种查询用作分页接口，需要把“时间之后”补成一个没有歧义的位置。

## 为同一时间补一个唯一后缀

把排序写成 `ORDER BY created_at DESC, id DESC`。时间相同时继续比较唯一 ID，才能确定 ID 4 之后还有 ID 3。这个按多个字段逐个比较的规则叫字典序，和先按姓、同姓再按名排列类似。

下一页的条件必须覆盖同样两个字段：

```sql
SELECT id, created_at
FROM feed_item
WHERE tenant_id = :tenant
  AND (
    created_at < :last_time
    OR (created_at = :last_time AND id < :last_id)
  )
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

`:tenant` 等写法表示应用的绑定参数。这里假定 `id` 唯一，`created_at` 非空，两个字段都按降序排列；游标值取自上一页实际返回的最后一行。若混用升序和降序，各字段比较方向也要相应改变，不能机械替换成一组小于号。

`id` 不需要和创建时间同步增长。它在这里负责给同时间的记录排出唯一顺序；时间本身已经决定了前后。反过来，只记 ID 再执行 `id < :last_id`，也不能保证延续按时间排序的结果。

如果时间类型精确到微秒，游标要保留同等精度。把 `12:00:00.123456` 截成 `12:00:00` 后再绑定回查询，续页边界就已经变了。字符串编码、时区转换与数据库字段类型同样需要保持一致。

## 索引帮助找到边界，不能替你定义边界

一种可考虑的表结构是：

```sql
CREATE TABLE feed_item (
    id BIGINT NOT NULL PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    KEY feed_page (tenant_id, created_at DESC, id DESC)
);
```

固定 `tenant_id` 后，索引剩余部分与查询顺序对应。它为按这个顺序取数提供了访问路径；实际是否选用，以及展开的 `OR` 条件扫描多少记录，仍要检查具体版本、数据和执行计划。不能从 SQL 长相推导出“永远只扫描一页”。

增加状态、权限或其他过滤条件后，还可能检查很多候选记录才能凑满一页。索引设计的成本问题与续页条件的正确性问题需要分别验证：查得很快的错误边界仍会漏行。

## 一个固定集合反例，再加一次更新

下面的 Python 程序模拟排序关系，没有连接数据库，也不模拟优化器。第一部分对比只带时间与带完整元组的续页；第二部分把尚未读到的 ID 3 从时间 100 改到 101。

```python
rows = [(100, 5), (100, 4), (100, 3), (99, 2), (98, 1)]
first = sorted(rows, reverse=True)[:2]
last_time, last_id = first[-1]
wrong = [r for r in rows if r[0] < last_time][:2]
right = [r for r in sorted(rows, reverse=True) if r < (last_time, last_id)][:2]
changed = [(101, 3) if r[1] == 3 else r for r in rows]
after_update = [r for r in sorted(changed, reverse=True) if r < (last_time, last_id)][:2]
print('first:', first)
print('time_only:', wrong)
print('composite:', right)
print('after_key_update:', after_update)
assert (100, 3) not in wrong and (100, 3) in right
assert not any(r[1] == 3 for r in after_update)
```

这组数据的运行结果是：

```text
first: [(100, 5), (100, 4)]
time_only: [(99, 2), (98, 1)]
composite: [(100, 3), (99, 2)]
after_key_update: [(99, 2), (98, 1)]
```

复合游标能在固定集合里补回 ID 3。更新之后，它却跑到了游标前面，后续向更旧方向翻页便读不到它。若已读过的记录被改到游标后面，也可能再次出现。

唯一顺序提供的是一个明确的比较边界。只有结果集成员与排序键保持不变、筛选条件一致、每次都从上一页末尾严格续页时，才可以据此遍历固定集合而不重复、不遗漏。修改后的集合已经不满足这些前提。

## 先决定用户要看哪一个集合

持续刷新的动态列表，可以把游标解释为“继续查看这个位置之后当前可见的记录”。此时应明确：新插入到前面的内容通常留给刷新；排序键变化可能改变可见集合。让排序键不可变，会减少跨边界移动，但仍不会冻结删除、过滤字段变化或补写的历史记录。

审计导出若要求“开始时符合条件的每一行恰好一次”，就要保存或维持那个集合。例如在资源允许时维持同一数据库快照，或者先物化待导出的 ID 集合。在 InnoDB 中，REPEATABLE READ 下同一事务的一致性读使用首次一致性读建立的快照；READ COMMITTED 则每次一致性读建立新快照，不能仅凭“同一个事务”承诺固定集合。事务还会看到自己的修改，因此这类导出应按只读用途设计。跨请求一直保持数据库事务会占用资源；只保存 ID 也不会自动冻结行内容，还要决定导出的是哪个版本的数据。这些选择属于导出语义，游标本身无法代劳。

记录一个最高时间或最高 ID 可以限制上界，却不足以冻结所有记录：低于上界的补写、已有行修改和删除仍可能改变结果。

接口里还应把游标绑定到原来的筛选范围与排序规则。拿“未完成任务”的游标去翻“全部任务”，原来的位置就失去了意义。可以把筛选摘要与排序版本一起编码；若使用签名，它防止的是客户端篡改，服务端仍要重新做权限检查。

验收分页时，除了往表头插入新行，还应加入三个用例：一页边界上有多个相同时间、时间值经过完整序列化往返、记录在两次请求间跨过游标。前两个检查边界是否正确，第三个检查接口有没有承诺超出它实际提供的一致性。

## 出处

- MySQL 8.4 Reference Manual：[LIMIT Query Optimization](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/limit-optimization.html)，同值顺序与确定性排序。
- MySQL 8.4 Reference Manual：[ORDER BY Optimization](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/order-by-optimization.html)，索引与排序条件。
- MySQL 8.4 Reference Manual：[Consistent Nonlocking Reads](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/innodb-consistent-read.html)，一致性读快照、隔离级别与事务自身修改。
- 延伸问题起点：[经典 MySQL 大数据量查询分页问题](https://cloud.tencent.com/developer/article/2385603)。本文的五行数据、更新反例与接口设计判断为另行构造的分析，不采用原文耗时作为性能保证。
