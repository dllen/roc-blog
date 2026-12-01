---
title: "Kafka 源码阅读：09. 传统 Controller"
date: 2026-01-15T10:00:00+08:00
description: "Kafka 传统 Controller 源码解析：基于 ZooKeeper 的选举机制、Partition 状态机、Leader 选举与元数据广播，以及它为什么在分区过万时成为 Failover 的瓶颈。"
taxonomies:
  tags: [Kafka, Source Code, Controller, ZooKeeper]
weight: 9
tldr: "在 Kafka 2.8 之前（以及 3.x 的 ZK 模式），Controller 是集群的核心管理器，强依赖 ZooKeeper。"
keywords: ["Kafka", "源码阅读", "09.", "传统", "Controller", "Source Code", "ZooKeeper"]
---
## 0. 本章定位

Kafka 源码阅读：09. 传统 Controller：本文为源码阅读系列的一部分，假设读者已掌握对应中间件的基本概念与 Java 并发编程。建议在本地搭好环境，跟着章节顺序逐节 Debug，不要一次性读完——Flink / Kafka / HBase 等系统的状态机跨多个类，单纯阅读很难形成肌肉记忆。

## 实战建议

读源码时建议配合官方文档 + 单测用例 + 实际日志三件套：单测展示 happy path，日志展示异常路径，文档提供整体架构。生产环境遇到问题，回到对应章节能节省大量调试时间。Kafka [官方文档](https://kafka.apache.org/documentation/) 里对 Controller 与 KRaft 的当前描述，可以和本章的老实现对照着读。

在 Kafka 2.8 之前（以及 3.x 的 ZK 模式），Controller 是集群的核心管理器，强依赖 ZooKeeper。

## 1. 选举机制

所有 Broker 启动时，都会尝试在 ZK 创建临时节点 `/controller`。
*   创建成功的 Broker 成为 Controller。
*   其他 Broker 监听该节点，一旦 Controller 宕机（节点消失），触发重新选举。

这套「抢临时节点」的玩法与 ZK 自己的 leader 选举是同一种思路，机制细节见 [ZooKeeper 的 Leader 选举](/blog/zookeeper/10-leader-election/)。

## 2. 职责

*   **Partition State Machine**: 管理分区状态 (New, Online, Offline, NonExistent)。
*   **Replica State Machine**: 管理副本状态。
*   **Leader Election**: 当 Leader 挂掉，从 ISR 中选出新 Leader，随后副本的追赶过程见 [副本同步机制](/blog/kafka/14-replication/)。
*   **Metadata Update**: 将最新的元数据广播给所有 Broker (`UpdateMetadataRequest`)。

## 3. 性能瓶颈

传统 Controller 是单线程处理所有事件的。当集群规模很大（Partition 数万）时：
1.  **Failover 慢**: Controller 切换需要从 ZK 加载所有元数据，非常耗时。
2.  **ZK 压力大**: 大量写入 ZK。

---
**Next**: [Kafka 源码阅读：10. KRaft 共识协议](../10-kraft-consensus/)
