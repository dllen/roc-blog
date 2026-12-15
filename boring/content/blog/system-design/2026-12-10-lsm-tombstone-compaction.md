---
title: "LSM 里的删除标记，为什么不能看到就扔掉"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "LSM 的删除标记看起来没有业务数据，却可能仍在阻挡磁盘其他文件中的旧值。用两份排序文件和一个旧快照解释过早清理怎样让数据复活，再结合 RocksDB 的普通点删除源码，区分快照可见性、层间覆盖证明与分布式副本垃圾回收的边界。"
tldr: "删除标记能否丢弃，需要证明不会暴露未处理的旧值，也不会破坏保留快照。压实参与了哪些文件，比“标记已经很旧”更关键。"
taxonomies:
  tags: ["RocksDB", "LSM", "存储"]
keywords: ["lsm-tombstone-proof", "RocksDB", "LSM", "存储"]
---

磁盘里有两份排序文件：较老的文件保存 `key=blue`，较新的文件保存“删除 key”。读取时看到新删除标记，就知道不能返回旧值。

如果压实时因为“这条记录没有值”就删掉标记，而那份旧文件没参与处理，下一次读取就可能重新找到 `key=blue`。数据被删除过，却又出现了。

删除标记通常称为 tombstone。它暂时保留的信息，正是“旧值不能再被当成当前值”。

## 压实只看到了哪些文件

LSM 把写入保存在不同的排序文件中，再通过 compaction 合并整理。一次压实未必包含整个数据库，也未必包含同一个 key 的所有历史版本。

简化为两个序号：

```text
序号 10：Put(key, blue)    位于未参加本次压实的旧文件
序号 20：Delete(key)       位于本次压实输入
```

如果只把序号 20 扔掉，序号 10 仍在，未来读取就可能把旧值视为结果。即使删除标记在本次输入里是“最老的一条”，也不能证明其他文件里没有更老的版本。

所以安全清理需要一份覆盖证明：本次处理与引擎的层级、键范围元数据，是否足以排除未覆盖的旧值。它不是看一眼标记年龄就能判断的事。

## RocksDB 的一个普通点删除分支

RocksDB 的 `CompactionIterator::ProcessDeletion` 源码快照中，普通点删除的一个清理分支同时检查了多项条件。它排除相应的 ingest-behind 许可，并要求删除序号满足最早保留快照的可见性判断。它还要求 `KeyNotExistsBeyondOutputLevel` 返回真。[1]

后一个条件针对输出层之外可能保留的 key，而不是仅查看当前输入中有没有旧值。源码注释还说明，本次压实输入里序号更小的记录，会在后续迭代规则中被丢弃。

这解释了为什么删除标记本身可以最终消失：它需要遮挡的旧值要么已被一并移除，要么已能证明不会从未处理范围里冒出来。这里描述的是一个具体普通点删除路径，不是说所有版本、所有删除类型都只有这一套规则。

## 快照保留的是过去能看到的状态

再加入一个序号 15 的读取快照。它建立在删除之前，应该仍能看到 `key=blue`；当前读取则应该看不到这个 key。

```text
快照 15：看到序号 10 的旧值
当前读取：看到序号 20 的删除效果
```

压实必须同时保留这两种观察所需的语义。它不能为了给当前读取省空间，把快照需要的旧版本一并扔掉；也不能移除遮挡信息后让当前读取重新看到旧值。RocksDB 的 snapshot 表示数据库某个特定状态，并带有对应序号。[2]

快照是按可见区间产生约束，并不是简单的“只要存在快照，就什么都不能清理”。引擎可以保留必要版本并应用不同优化。上面源码分支的快照条件，是其清理证明的一部分，不能反推为所有场景的唯一必要条件。

## 点删除规则，不要扩展成所有墓碑规则

范围删除、SingleDelete、用户时间戳和特殊导入路径都有额外语义。把普通 Delete 的一个分支套到这些路径上，可能漏掉关键条件。[1]

同样，这里讨论的是单个 RocksDB 实例的文件、序号与快照。分布式数据库还可能需要保证离线副本不会带回旧值；那涉及副本同步、修复和自己的垃圾回收协议。单机输出层之外没有 key，不等于整个集群永远不会重新引入旧数据。

实际排查“删除后空间为什么没下降”时，可以先问：删除是否已刷新到文件，压实覆盖哪些层与键范围，是否有长期快照，以及是否使用了其他删除类型。仅凭 tombstone 很旧或一次 compaction 已完成，尚不足以认定它已经可以安全清除。

## 来源

[1] RocksDB：[compaction_iterator.cc](https://github.com/facebook/rocksdb/blob/main/db/compaction/compaction_iterator.cc)，`CompactionIterator::ProcessDeletion`；本文对应该函数的普通点删除分支，源码会继续演进。

[2] RocksDB：[snapshot.h](https://github.com/facebook/rocksdb/blob/main/include/rocksdb/snapshot.h)，Snapshot 状态与 SequenceNumber。

[3] RocksDB：[compaction.h](https://github.com/facebook/rocksdb/blob/main/db/compaction/compaction.h)，`KeyNotExistsBeyondOutputLevel` 的接口说明。
