---
title: "Flink 源码阅读：19. Flink SQL 编译流程"
date: 2026-01-13T05:00:00+08:00
description: "从 SQL 语句到 Physical Plan：Flink 源码里 Calcite 的 Parser、Validator 与 Optimizer 各做了什么，为什么 Column not found 只在 Validator 阶段抛出，慢查询又该看哪一棵 RelNode 树。"
taxonomies:
  tags: [Flink, Source Code, SQL, Calcite, Planner]
weight: 19
tldr: "从 SQL 语句到 Physical Plan。Calcite 在 Flink SQL 中的应用。"
keywords: ["Flink", "源码阅读", "19.", "SQL", "编译流程", "Source Code", "Calcite", "Planner"]
---

Flink 源码中，SQL 引擎基于 Apache Calcite。








## 实战建议

定位慢 SQL 时，先看 EXPLAIN 打印出来的 RelNode 树：Calcite 优化前后的差异可以直接对比。

## 0. 本章定位

Flink SQL 基于 Apache Calcite：Parser（SQL → SqlNode）→ Validator（结合 Catalog 校验）→ Logical Plan（RelNode / 关系代数）。再往后两步是优化（RBO/CBO + 自定义 FlinkRule）→ Physical Plan（DataStreamRel / DataSetRel）。本章讲前两步，理解后续 CodeGen 的基础。SQL 报错（如 Column not found）大多在 Validator 阶段抛：表存不存在、字段类型对不对，这一步才第一次查。慢查询大多出在 RBO/CBO 优化不足，需看 RelNode 树调优。建议结合 Table Runtime 章一起读。

## 1. Parser (解析)
使用 Calcite Parser 将 SQL 字符串解析为 AST (抽象语法树)，即 `SqlNode`。

## 2. Validator (验证)
使用 Calcite Validator 结合 `Catalog` (元数据) 验证 SQL 的合法性（表是否存在、字段类型是否匹配）。
输出 `RelNode` (Relational Node) 树，这是逻辑执行计划。

## 3. Optimizer (优化)
使用 Calcite Volcano Planner 或 Hep Planner 进行优化。
*   **Rule-based Optimization (RBO)**: 谓词下推、列裁剪。
*   **Cost-based Optimization (CBO)**: Join Reorder。
最终生成 Flink 的物理执行计划 (`FlinkPhysicalRel`)。

规则与代价模型本身是 Calcite 的，细节见官方文档 [Apache Calcite](https://calcite.apache.org/docs/)。

## 4. Translation (翻译)
最后，将 Physical Plan 翻译为 `Transformation` 树（DataStream API 的底层对象）。
这样，SQL 任务就变成了普通的 DataStream 任务。

本章属于 [Flink 源码阅读](/blog/flink/) 的 Table 部分，物理计划之后如何落成代码，见 [20. Table Runtime](/blog/flink/20-table-runtime/)。
