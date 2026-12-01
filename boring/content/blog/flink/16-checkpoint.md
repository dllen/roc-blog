---
title: "Flink 源码阅读：16. Checkpoint 核心流程"
date: 2026-01-13T02:00:00+08:00
description: "Chandy-Lamport 在 Flink 里的落地：Coordinator 向 Source 注入 Barrier、多输入 Task 的 Barrier 对齐、异步快照的两个阶段，以及非对齐快照在反压下为什么能救回超时。"
taxonomies:
  tags: [Flink, Source Code, Checkpoint, Fault Tolerance]
weight: 16
tldr: "Barrier 对齐是 Exactly-Once 的关键：多输入 Task 必须等所有通道的 Barrier 到齐才快照；非对齐快照把 in-flight data 一起写进快照，代价是恢复时要更多缓冲。"
keywords: ["Flink", "源码阅读", "16.", "Checkpoint", "核心流程", "Source Code", "Fault Tolerance"]
---

Flink 的容错机制基于 **Chandy-Lamport 分布式快照算法**。这一章顺着 Flink 源码，把 Checkpoint 从注入到落盘走一遍。




## 0. 本章定位

Checkpoint 是 Flink 容错的基石：基于 Chandy-Lamport 分布式快照算法，CheckpointCoordinator 向 Source Task 注入 CheckpointBarrier。Barrier 随数据流向下游流动，到多输入 Task 时触发 Alignment（对齐）。对齐是 Exactly-Once 的关键——保证 Barrier 前的数据全处理完、Barrier 后的数据才开始处理。本章讲 Coordinator / 状态后端 / 文件系统的协作，是后续 [Two-Phase Commit](/blog/flink/17-two-phase-commit/)（17）和 [HA](/blog/flink/18-high-availability/)（18）的前置。

## 1. Barrier 注入
CheckpointCoordinator 向所有的 Source Task 发送 `CheckpointBarrier`。
Barrier 随着数据流向下游流动。

## 2. Barrier 对齐 (Alignment)
对于多输入的 Task（如 KeyBy 后的 Reduce）：
*   Task 必须等待**所有**输入通道的 Barrier 都到达，才能进行 Snapshot。
*   **Exactly-Once**: 在等待期间，已收到 Barrier 的通道的数据会被**缓存**起来，不能处理（否则状态就“超前”了）。
*   **At-Least-Once**: 不等待，直接处理。可能导致数据重复。
*   **Unaligned Checkpoint**: 不对齐。直接将 Barrier 之前的数据（In-flight data）也作为 Snapshot 的一部分保存下来。大大降低了反压下的 Checkpoint 超时率。

## 3. 异步快照 (Async Snapshot)
StateBackend 执行 Snapshot 时，通常分为同步和异步两个阶段。
*   **同步阶段**: 暂停处理数据，Copy On Write 或者是 RocksDB Iterator。耗时极短。
*   **异步阶段**: 将数据上传到 HDFS/S3。Task 继续处理数据。

---

**相关阅读**：[状态后端](/blog/flink/15-state-backend/) 讲快照到底写到哪里，[反压](/blog/flink/09-backpressure/) 讲 Barrier 对齐为什么会被拖垮；参数口径以官方 [Checkpointing 文档](https://nightlies.apache.org/flink/flink-docs-stable/docs/ops/state/checkpoints/) 为准。
