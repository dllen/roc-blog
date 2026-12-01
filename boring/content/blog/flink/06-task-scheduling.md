---
title: "Flink 源码阅读：06. Task 调度与执行"
date: 2026-01-12T16:00:00+08:00
description: "TaskManager 收到 SubmitTask 之后怎么把任务跑起来：Slot、Task、SubTask 的层级关系，Slot Sharing 与 CoLocation 的取舍，以及单线程加 Mailbox 模型的执行方式。"
taxonomies:
  tags: [Flink, Source Code, Task, Thread Model]
weight: 6
tldr: "TaskManager 如何启动 Task？Slot、Task、SubTask 的关系，以及 Task 线程模型。"
keywords: ["Flink", "源码阅读", "06.", "Task", "调度与执行", "Source Code", "Thread Model"]
---

Flink 源码里，JobMaster 分配好 Slot 后，TaskManager 接收到 `SubmitTask` 请求。






## 0. 本章定位

Task 调度涉及 Slot 分配、Slot Sharing、CoLocation Constraint 三层机制。本章配合 [ExecutionGraph](/blog/flink/05-executiongraph/) 看：JobMaster 通过 SlotPool 申请 Slot，TaskManager 的 TaskSlot 表分配具体资源。同 SlotSharingGroup 的算子共享一个 Slot——这是 Flink 资源利用率比 Spark 高的关键（Spark 每个 Task 一个 Executor）。CoLocation 用于迭代计算强制两个算子在同一 TM。生产中遇到 Slot 不够或调度慢，看 ResourceManager 日志和 [反压指标](/blog/flink/09-backpressure/)。

## 1. Task 与 SubTask
*   **SubTask**: Flink 并行执行的最小单位。一个 ExecutionVertex 对应一个 SubTask。
*   **Task**: 在 TaskManager 内部，SubTask 被封装为 `Task` 对象。

## 2. 线程模型
Flink 采用**单线程模型**执行 Task。
每个 `Task` 启动一个独立的线程 (`Task.run()`)。
在这个线程中，依次执行：
1.  加载 Operator Chain。
2.  初始化 StateBackend。
3.  开始处理数据 (`invokable.invoke()`)。

## 3. Slot Sharing (Slot 共享)
为了提高资源利用率，Flink 允许不同 JobVertex 的 SubTask 共享同一个 Slot。
前提是它们属于同一个 Slot Sharing Group。
这意味着一个 Slot 中可能运行多个 SubTask（例如 map 和 sink 跑在一起）。
但在代码层面，它们依然是**独立的线程**。

## 4. Mailbox 模型 (邮箱模型)
Flink 1.10+ 引入了 Mailbox 模型。
Task 线程不仅处理数据，还处理“邮件”（Action）。
*   Checkpoint 触发
*   Timer 触发
*   数据处理
所有操作都在 Main Thread 中串行执行，**避免了复杂的锁竞争**。
这是 Flink 高性能的关键之一。Task 线程从创建、运行到结束的状态流转，官方文档的 [Task Lifecycle](https://nightlies.apache.org/flink/flink-docs-stable/docs/internals/task_lifecycle/) 一节讲得最清楚，可以对照着读。
