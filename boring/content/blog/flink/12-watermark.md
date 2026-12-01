---
title: "Flink 源码阅读：12. Watermark 机制"
date: 2026-01-12T22:00:00+08:00
description: "Watermark 是 Flink 处理 Event Time 与乱序数据的核心。本文从源码看 Periodic / Punctuated 两种生成策略、跨算子传播的「下取最小」规则，以及它和 Allowed Lateness、Idle Source 的配合。"
taxonomies:
  tags: [Flink, Source Code, Watermark, Time]
weight: 12
tldr: "水位线 (Watermark) 的生成、传播与处理乱序数据的原理。"
keywords: ["Flink", "源码阅读", "12.", "Watermark", "机制", "Source Code", "Time"]
---

在 Flink 源码里，Watermark 是处理 Event Time 和乱序数据的核心机制。








## 实战建议

Watermark 与 Allowed Lateness、EventTime 触发器共同决定窗口的最终行为，建议和[窗口](/blog/flink/13-window/)、[TimerService](/blog/flink/14-timerservice/) 两章一起读，避免单独理解产生偏差。

## 0. 本章定位

Watermark 让 Flink 能用 Event Time 处理乱序数据。本章讲 Periodic / Punctuated 两种生成策略、WatermarkGenerator 接口实现、Watermark 在算子间的传播规则（下取最小）、与窗口、Checkpoint、Idle Source 的协同。生产中调参：auto.watermark.interval（生成周期）、idle.timeout（空闲 Source 不阻塞 watermark 推进）必读本章。乱序数据严重时需配合 Allowed Lateness 使用。建议结合窗口与 TimerService 章一起读。

## 1. Watermark 生成
Watermark 是一种特殊的流元素 (`StreamElement`)。
通常在 Source 之后，通过 `assignTimestampsAndWatermarks` 生成。
`WatermarkGenerator` 接口定义了生成逻辑（Periodic 或 Punctuated）；两种策略的语义在官方 [Timely Stream Processing](https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/) 文档里有对照说明。

## 2. Watermark 传播
Watermark 随着数据流向下游传播。
*   **One-to-One**: 直接透传。
*   **Many-to-One (Shuffle)**: 下游 Task 有多个输入通道。它必须维护每个通道的 Watermark 值。
    *   Task 的当前 Watermark = `min(Channel 1 WM, Channel 2 WM, ...)`。
    *   只有当所有上游的 Watermark 都推进了，下游的 Watermark 才会推进。

## 3. 处理乱序
Watermark 是一个时间戳 T，表示“T 之前的数据都已到齐”。
如果来了一个时间戳 t < T 的数据，就是迟到数据 (Late Event)。
Window Operator 会根据 Watermark 触发窗口计算。
