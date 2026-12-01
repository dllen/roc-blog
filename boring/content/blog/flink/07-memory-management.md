---
title: "Flink 源码阅读：07. 内存管理机制"
date: 2026-01-12T17:00:00+08:00
description: "Flink 如何管理堆外内存？从 TaskManager 的四块内存划分讲到 MemorySegment 与 Network Buffer Pool，解释自研内存管理为何能绕开 JVM GC，以及 taskmanager.memory.* 配错为何会直接 OOM。"
taxonomies:
  tags: [Flink, Source Code, Memory, Buffer]
weight: 7
tldr: "Flink 如何管理堆外内存？MemorySegment 与 Network Buffer 的设计。"
keywords: ["Flink", "源码阅读", "07.", "内存管理机制", "Source Code", "Memory", "Buffer"]
---

Flink 源码里并没有完全依赖 JVM 的垃圾回收，而是自己实现了一套内存管理机制。






## 0. 本章定位

Flink 自研内存管理是为了绕过 JVM GC 对大堆的不友好（State 几十 GB 时 Full GC 不可接受）。TaskManager 内存分四块。第一块 Heap 放用户代码 + HashMapState，第二块 Off-Heap Network 放网络缓冲 + 直接内存，第三块 Managed Memory 留给 RocksDB + Sorting + Hash table 预分配，第四块是 JVM Overhead。本章解析各块边界与申请/释放逻辑，建议结合 TaskManager 配置参数 taskmanager.memory.* 一起读——managed.memory 配错会直接 OOM。

## 1. 内存模型
TaskManager 的内存分为：
*   **Heap Memory**: 用户代码对象，StateBackend (Heap) 使用。
*   **Off-Heap Memory (Direct Memory)**:
    *   **Network Memory**: 用于网络传输的 Buffer。
    *   **Managed Memory**: 用于 RocksDB StateBackend, Batch 排序/Join 算法。
    *   **Framework Off-Heap**: Flink 框架自身使用。

各块的默认比例与推导规则见官方文档 [Memory Configuration](https://nightlies.apache.org/flink/flink-docs-stable/docs/deployment/memory/mem_setup/)。

## 2. MemorySegment
Flink 内存管理的最小单元是 `MemorySegment`。
它是一个抽象类，封装了对一段内存的访问（支持 Heap 和 Off-Heap）。
类似 Netty 的 `ByteBuf`，但更轻量。
底层使用 `Unsafe` 进行高效的内存操作。

## 3. Network Buffer Pool
网络传输需要大量的 Buffer。
Flink 预先申请一大块 Direct Memory，切分成 32KB 的片段，放入 `NetworkBufferPool`。
每个 InputGate/ResultPartition 向 Pool 申请 Buffer。
**零拷贝**: 数据从 Netty 接收 -> Network Buffer -> Operator 处理，全程使用 Direct Memory，减少了拷贝。

这一章属于 [Flink 源码阅读](/blog/flink/) 的内存部分，Buffer 在网络层怎么流转，见下一章 [08. Network Stack](/blog/flink/08-network-stack/)。
