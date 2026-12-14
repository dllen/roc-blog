---
title: "一辆小车到底需要几颗螺丝？"
date: 2026-12-14
draft: true
description: "一辆玩具车有两组车轮，每组需要三颗螺丝。车身还直接使用四颗。物料表里螺丝只出现两行，不能据此下采购单。从一辆车开始，沿装配关系把上一级数量与每组用量相乘。走车轮这条路得到六颗，直接安装那条路是四颗。两条路径要在终点相加。"
tldr: "从一辆车开始，沿装配关系把上一级数量与每组用量相乘。走车轮这条路得到六颗，直接安装那条路是四颗。两条路径要在终点相加。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["嵌套装配", "SQLite", "递归与序列"]
---

一辆玩具车有两组车轮，每组需要三颗螺丝。车身还直接使用四颗。物料表里螺丝只出现两行，不能据此下采购单。

以下示例使用 SQLite 3.55.0。

```sql
WITH RECURSIVE part(a,b,n) AS (VALUES('car','axle',2),('axle','bolt',3),('car','bolt',4)),
 need(x,n) AS (VALUES('car',1) UNION ALL
 SELECT p.b,need.n*p.n FROM need JOIN part p ON need.x=p.a)
SELECT sum(n) AS bolts FROM need WHERE x='bolt';
```

```text
bolts
10
```

从一辆车开始，沿装配关系把上一级数量与每组用量相乘。走车轮这条路得到六颗，直接安装那条路是四颗。两条路径要在终点相加。

把直接使用量改成六颗，两条路径各贡献六颗，总数应当是十二。按零件名和数量一起去重会丢掉一半需求。

这里假定物料表无环且用量都是按一件上级组件给出的。即使两条路径算出相同用量，也要保留两份需求。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#recursivecte)
