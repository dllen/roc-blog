---
title: "同一个零件装在两处，递归查询该去重吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "一套设备的左右两个组件用到了同一种零件。递归查物料时，两条路径恰好给出一样的编号和数量，去重让采购清单少了一半。用一条额外的回边对照节点、路径与累计用量，判断查询什么时候该停。"
tldr: "查可达零件时只保留编号并去重。计算用量要保留独立路径，沿途相乘、末端相加。检测装配环时只检查当前路径，并将异常单独报告。"
taxonomies:
  tags: ["SQL", "SQLite", "递归去重与路径计数"]
keywords: ["递归 CTE","UNION ALL","物料清单","环路检测"]
slug: "sql-recursive-paths"
draft: false
---

同一个零件装在两处，递归查询该去重吗？假设一套设备左右各有一个支架，两个支架都要装两颗同规格的螺丝。仓库只需要准备一种螺丝，装配工却要领走四颗。

有意思的地方在于，左右两条装配路径走到最后，交到数据库手里的都可能是同一行“螺丝，二”。如果查询到这里已经把两行并成一行，外面再写多少次求和也找不回另外两颗。

## 查一份零件目录

用 `P` 表示整机，`L` 和 `R` 表示左右支架，`S` 表示螺丝。下面的查询都能在空白 SQLite 3.55.0 数据库里独立执行。先只管从整机开始能碰到哪些编号。

```sql
WITH RECURSIVE part(parent,child) AS (
  VALUES ('P','L'),('P','R'),('L','S'),('R','S')
), reachable(id) AS (
  VALUES ('P')
  UNION
  SELECT child FROM part JOIN reachable ON parent=id
)
SELECT id FROM reachable WHERE id<>'P' ORDER BY id;
```

```text
id
L
R
S
```

最初只有整机一行。顺着它能找到左支架和右支架，各自又能找到螺丝。递归部分用了 `UNION`，完全相同的行不会第二次进入待处理队列。这里只有编号这一列，所以两次遇到螺丝，最多再处理一次这个编号。把整机从最后的目录中拿掉，得到三个零件编号。

如果有人把螺丝错误地登记成整机的上级，沿着螺丝又能找到整机。上面的查询仍然能停下，因为整机已经访问过。能把目录列完，却无法证明装配关系没有填错。

## 两条路径各交一份数量

采购想问每生产一套需要多少颗螺丝。每条边上的数代表一个上级需要几个下级。让递归过程携带到达当前零件时的需求量。下面写出两份几乎一样的计算，区别只在中间那个 `ALL`。

```sql
WITH RECURSIVE part(parent,child,n) AS (
  VALUES ('P','L',1),('P','R',1),('L','S',2),('R','S',2)
), merged(id,qty) AS (
  VALUES ('P',1)
  UNION
  SELECT child,qty*n FROM part JOIN merged ON parent=id
), paths(id,qty) AS (
  VALUES ('P',1)
  UNION ALL
  SELECT child,qty*n FROM part JOIN paths ON parent=id
)
SELECT (SELECT sum(qty) FROM merged WHERE id='S') AS merged,
       (SELECT sum(qty) FROM paths WHERE id='S') AS needed;
```

```text
merged | needed
2 | 4
```

左边的查询虽然多带了数量，左右支架传来的编号和数量仍然完全相同。右边每条装配路径都保留一次，到末端汇总才得到四颗。若改成右支架装三颗，两个查询都会算出五颗。挑一套左右不对称的设备来验收，恰好会把这个缺陷藏起来。

再改一下，整机需要两个左支架、一个右支架，每个支架仍装两颗螺丝。走过左支架时数量从一变成二，到螺丝时再乘二，得到四颗。右边另有两颗。沿路径相乘和跨路径相加发生在不同的地方。这个算法还要求装配表没有误录的重复边，重复的需求行也会被算两次。

## 记录走过的路，找出回边

`UNION ALL` 会继续接受重复行，因此上面的用量查询要求装配关系没有环。真要排查坏数据，可以保留当前路径，在准备进入已经走过的编号时记下异常，停止沿这条分支延伸。

```sql
WITH RECURSIVE edge(a,b) AS (
  VALUES ('P','L'),('P','R'),('L','S'),('R','S'),('S','P')
), walk(id,path,cycle) AS (
  VALUES ('P','/P/',0)
  UNION ALL
  SELECT b,path||b||'/',instr(path,'/'||b||'/')>0
  FROM walk JOIN edge ON a=id WHERE cycle=0
)
SELECT path FROM walk WHERE cycle=1 ORDER BY path;
```

```text
path
/P/L/S/P/
/P/R/S/P/
```

两个支架都能走到螺丝，螺丝又指回了各自路径上出现过的整机。路径两端的斜杠很重要，它能避免把一号零件误认成十一号的一部分。这里约定编号本身不含斜杠。编号是任意文本时，需要换成有明确边界的存储方式。

给递归结果随手添上层数，反而可能把原来会停的查询改坏。整机出现在第零层和第三层，整行已经不同，再绕一圈就到第六层。即便保留 `UNION`，去重也认不出这些是同一个节点。

查环还有一个成本。第一份目录最多让每个编号进一次队列，带路径的查询却要保留到达同一编号的多条走法。假设两级之间各有两种选择，走完一级有两条路径，第二级四条，再往下还会继续翻倍。整张表没有环，路径也可能多得出乎意料。排查时可以从一套有问题的设备开始。若设置最大层数保护查询，碰到上限的结果应标明尚未走完，不能把没找到环填成没有环。

遇到这样的装配表，应当把回边交回去核对，修正后再算用量。截断循环后剩下的有限行只能帮人定位错误，采购员没法凭它们签出一份完整的领料单。

## SQLite 参考资料

[递归公共表表达式](https://www.sqlite.org/lang_with.html)、[SELECT 的连接、集合与排序](https://www.sqlite.org/lang_select.html)、[SQLite 内置函数](https://www.sqlite.org/lang_corefunc.html)。
