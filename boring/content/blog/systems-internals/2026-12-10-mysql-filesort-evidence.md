---
title: "看到 Using filesort，先别给 MySQL 加内存"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "MySQL 执行计划里的 Using filesort 只能证明查询需要额外排序，无法单独证明落盘或内存不足。结合索引顺序、覆盖范围和 optimizer trace，说明如何区分计划与运行证据，并指出 MySQL 8.4 中已经无效的旧参数，避免用放大排序缓冲区代替定位瓶颈。"
tldr: "先区分额外排序、实际落盘和索引回表成本；MySQL 8.4 的 max_length_for_sort_data 已无效，sort_buffer_size 要结合运行证据与并发评估。"
taxonomies:
  tags: ["MySQL", "性能优化"]
keywords: ["Using filesort", "optimizer trace", "sort_buffer_size", "MySQL 8.4"]
---

`Using filesort` 出现在 MySQL 执行计划里，能说明查询需要额外排序。它无法单独回答“有没有写临时磁盘文件”，更无法说明把排序缓冲区调大就能解决慢查询。

MySQL 8.4 的 ORDER BY 文档把索引提供顺序、额外排序和实际排序信息分开描述。排查时也需要保留这几层区别，否则很容易把一条索引访问问题，处理成一次全局内存扩容。

## 为什么已经有索引，还是需要排序

假设一张联系人表有 `id` 主键，以及 `city`、`name`、`age` 字段。现有索引只有 `city`，查询如下：

```sql
SELECT city, name, age
FROM contact
WHERE city = 'sample_city'
ORDER BY name
LIMIT 20;
```

城市索引能帮助找到符合条件的记录，但它没有为这些记录提供所需的姓名顺序。查询可能读出候选记录后，再按姓名排序。这时 `Using filesort` 表达的就是额外排序步骤。

换成 `(city, name)` 索引后，对固定城市，索引可以提供姓名顺序。但查询还要返回 `age`，这个列不在索引里，取齐结果可能需要通过主键访问表记录。若回表预计比直接扫表更贵，优化器也可能放弃这个索引。

再加入 `age`，索引有机会覆盖查询需要的列，减少获取缺失字段的访问。然而更宽的索引需要更多存储和写入维护。单独消除 `Using filesort`，并不等于找到了总体成本最低的方案。

若接口还要求稳定分页，应额外使用唯一字段打破同名记录的平局；这里的查询只说明排序成本，没有承诺同名记录的固定顺序。

## filesort 可以完全在内存中完成

名字里的 file 很容易让人联想到磁盘。实际执行时，排序缓冲区能容纳所需数据，就可能全程在内存里处理；需要时才使用临时磁盘文件。小 LIMIT 的查询也可能采用适合获取少量结果的内存排序优化。

因此，一条 `Using filesort` 查询可能很快；一条没有这个标签的查询也可能花费大量时间读取表记录。它们需要的证据不同：

| 看到的信息 | 可以判断什么 | 还缺什么 |
|---|---|---|
| `Using filesort` | 有额外排序步骤 | 是否落盘、排序是否主耗时 |
| 没有 `Using filesort` | 计划未报告这个额外排序步骤 | 扫描、回表和其他步骤的成本 |
| trace 中临时文件数量 | 这次执行对应排序的临时文件使用情况 | 整条查询的其他I/O与等待 |
| trace 中峰值排序内存 | 对应排序的实际峰值 | 并发查询与进程总内存 |

“没有排序临时文件”也不能推导出整条 SQL 完全没有磁盘访问。表读取、其他临时操作和缓存状态都在这个判断之外。

## 把计划与这一次执行连起来

可以先看查询计划，确认筛选、索引和额外排序的关系。需要了解排序内部情况时，在受控会话里对目标语句启用 optimizer trace。下面是供测试库使用的操作示例，需要换成自己的表与有代表性的条件：

```sql
EXPLAIN
SELECT city, name, age
FROM contact
WHERE city = 'sample_city'
ORDER BY name
LIMIT 20;

SET optimizer_trace = 'enabled=on';

SELECT city, name, age
FROM contact
WHERE city = 'sample_city'
ORDER BY name
LIMIT 20;

SELECT TRACE,
       MISSING_BYTES_BEYOND_MAX_MEM_SIZE,
       INSUFFICIENT_PRIVILEGES
FROM information_schema.OPTIMIZER_TRACE;

SET optimizer_trace = 'enabled=off';
```

不要把某篇文章的示例 JSON 当成自己这次运行的结果。trace 中，`filesort_summary`、`sort_mode`、`peak_memory_used` 和临时文件相关信息，可以帮助解释排序究竟携带哪些内容、实际用了多少内存。输出结构以运行版本为准。`MISSING_BYTES_BEYOND_MAX_MEM_SIZE` 大于零表示 trace 因内存限制而不完整；`INSUFFICIENT_PRIVILEGES` 为 1 表示权限不足，不能把空 trace 解释成没有优化过程。缺少字段也不能解释成数值为零。

排序元组若携带行定位信息，排完后还需要据此获取数据；若携带查询所需附加字段，就可能直接从排序结果读取这些列。这解释了“排序记录宽度”和“后续取行次数”的交换关系，但不宜把所有查询强行归入一张固定的单路、双路流程图。

## 两个排序参数在 MySQL 8.4 中的作用

`max_length_for_sort_data` 曾被用来讨论排序记录的长度选择。MySQL 8.4 官方文档明确说明，这个变量已经弃用且没有作用。在这个版本里继续用它切换所谓排序模式，实验的前提就不成立。历史版本的文章需要和对应版本一起看。

`sort_buffer_size` 则仍与排序缓冲区有关。MySQL 会按需逐步分配排序内存，并不是每条小查询一开始就吃满设定值。不过，把配置值调大，仍可能提高多个并发大排序同时进行时的内存需求。

举个容量估算：假设同时有 64 个排序，每个都增长到 8 MiB，仅这些排序缓冲区的合计就达到 512 MiB。这是指定前提下的算术，既不表示启动时已预留这些内存，也不是数据库进程总内存的上限；连接、执行器和其他缓冲区还要另算。

只有当运行证据指向排序确实溢出、减少排序输入或调整索引不合适，并且并发内存预算允许时，放大缓冲区才有明确的验证目标。可以先在单个会话里比较相同数据与查询条件下的变化，再决定是否调整更大范围的配置。

应记录候选行数、回表与排序临时文件怎样变化，以及这些变化是否解释了耗时。只记录标签消失，下一次遇到另一种数据分布时，仍然不知道该改什么。

## 出处

- MySQL 8.4 Reference Manual：[ORDER BY Optimization](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/order-by-optimization.html)，索引排序、filesort、排序元组与 trace。
- MySQL 8.4 Reference Manual：[The INFORMATION_SCHEMA OPTIMIZER_TRACE Table](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/information-schema-optimizer-trace-table.html)，截断字节与权限字段。
- MySQL 8.4 Reference Manual：[Server System Variables](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/server-system-variables.html#sysvar_max_length_for_sort_data)，`max_length_for_sort_data` 与 `sort_buffer_size`。
