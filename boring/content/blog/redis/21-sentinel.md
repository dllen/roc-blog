---
title: "Redis 源码阅读：21. Sentinel (哨兵模式)"
date: 2026-01-11T19:00:00+08:00
description: "Sentinel 如何实现自动故障转移？主观下线与客观下线的判定区别，Leader 选举为什么能借用 Raft，以及从选新主、升级、通知到重配置的完整恢复顺序，附源码入口与关键配置项说明。"
taxonomies:
  tags: [Redis, Source Code, Distributed, Sentinel, HA]
weight: 21
tldr: "Sentinel 如何实现自动故障转移？主观下线与客观下线的区别，Raft 算法在 Leader 选举中的应用。"
keywords: ["Redis", "源码阅读", "21.", "Sentinel", "哨兵模式", "Source Code", "Distributed", "HA"]
---
## 0. 本章定位

Redis 源码阅读：21. Sentinel (哨兵模式)：本文为源码阅读系列的一部分，假设读者已掌握对应中间件的基本概念与 Java 并发编程。建议在本地搭好环境后按章节顺序逐节 Debug，不要一次性读完——Flink / Kafka / HBase 等系统的状态机跨多个类，单纯阅读很难形成肌肉记忆。

## 实战建议

读源码时建议配合官方文档 + 单测用例 + 实际日志三件套：单测展示 happy path，日志展示异常路径，文档提供整体架构。生产环境遇到问题，回到对应章节能节省大量调试时间。

Sentinel 是 Redis 的高可用解决方案。它是一个运行在特殊模式下的 Redis 服务器。
代码位于 `src/sentinel.c`。

## 1. 监控 (Monitoring)
Sentinel 默认每秒向 Master, Slave 和其他 Sentinel 发送 `PING`。
*   **主观下线 (SDOWN)**：如果实例在 `down-after-milliseconds` 时间内未回复，当前 Sentinel 认为它下线了。
*   **客观下线 (ODOWN)**：如果 Sentinel 认为 Master SDOWN 了，它会向其他 Sentinel 询问。如果超过 `quorum` 个 Sentinel 都认为 Master 下线了，那么 Master 就被判定为客观下线。

## 2. Leader 选举
当 Master 被判定 ODOWN 后，需要选出一个 Sentinel Leader 来执行故障转移。
选举算法基于 **Raft** 协议。
简单来说，想当 Leader 的 Sentinel 会先发起投票，如果获得超过半数 Sentinel 的支持，就成为 Leader。

## 3. 故障转移 (Failover)
Leader Sentinel 负责执行 Failover：
1.  **选新主**：从所有 Slave 中选出一个状态最好、数据最新的 Slave。
2.  **升级**：向该 Slave 发送 `SLAVEOF NO ONE`，让它成为新 Master。
3.  **通知**：通过 Pub/Sub 通知客户端新 Master 的地址。
4.  **重配置**：向其他 Slave 发送 `SLAVEOF new_master_ip`，让它们复制新 Master。
5.  **老主归队**：当旧 Master 恢复上线时，让它成为新 Master 的 Slave。

本章只讲状态机与切换流程；其余模块的入口见 [Redis 源码地图](../01-redis-source-code-map/)，全系列的章节顺序见 [源码阅读总览](../00-redis-source-code-outline/)。配置项与运维细节以 [Redis 官方 Sentinel 文档](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/) 为准。
