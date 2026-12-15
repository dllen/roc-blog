---
title: "每家门店都交过日报，怎么还缺两份？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "门店名单齐了，日期也齐了，汇总表却少两份日报。把应交的门店和日期配成一张清单，再把重交、待审和空门店放到同一份结果里，看清哪些缺口可以靠差集发现，哪些要核对数量。"
tldr: "检查应交组合时对完整键做差集。若同一组合可欠多份，就按键比较数量。待审状态另算，不能从没有失败记录推断全部通过。"
taxonomies:
  tags: ["SQL", "SQLite", "集合、次数与缺报"]
keywords: ["SQL EXCEPT","集合差集","NOT EXISTS","日报缺失"]
slug: "sql-missing-pairs"
draft: false
---

每家门店都交过日报，怎么还缺两份？两家店各营业两天，总共收到了四条记录。系统统计，提交过的门店有两家，出现过的日期有两个。两位店长都连着按了两回提交，刚好把漏填的两张表挡住了。

要发催交通知，至少得能在消息里写出哪家店、哪一天。沿着这条线索倒着想，核对之前先得拿到所有应该填进通知里的组合。

## 四条记录可以只交了两份表

假设甲乙两家店两天都营业，表格重交覆盖旧版。用字母代表门店，数字代表日期。下面每段 SQL 都能在 SQLite 3.55.0 中单独运行。

```sql
WITH shops(s) AS (VALUES ('A'),('B')),
     days(d) AS (VALUES (1),(2)),
     received(s,d) AS (VALUES ('A',1),('A',1),('B',2),('B',2))
SELECT s,d FROM shops CROSS JOIN days
EXCEPT
SELECT s,d FROM received
ORDER BY s,d;
```

```text
s | d
A | 2
B | 1
```

左侧 `CROSS JOIN` 逐店配上两个日期，生成四个应交位置。右侧出现过的组合从左侧移除。甲的一号表出现两次，也只能填上甲的一号位置，无法替乙交一号表。互换店名和日期检查，遗漏的那两对就能复现。

这里有一项容易忽略的业务假设。若乙一号尚未开业，生成的四个位置里就有一个是虚构的。实际有排班表时，尽量从排班中取出应交的店和日期。若临时停业需要提交零营业额的说明，那一天仍要保留。数据库里看不到流水，与是否应当交表是两件事。

还要当心多带一列。`EXCEPT` 比较选出来的整行，左边写着应交日期，右边再拼个提交时间，就把问题换成了两个时刻是否相等。只比较店号和日期这两列就足够。把两个编号直接拼起来也有歧义，一号店二十三日和十二号店三日都可能写成 `123`。

## 一份已经收到，另一份仍然欠着

现在把要求改成每天早晚班各交一份。若能拿到班次，给上面的两列再加一列班次即可。最麻烦的是旧系统只留下了份数。甲的一号表已经交了一份，按刚才的差集查，它会彻底消失。

```sql
WITH due(s,d,n) AS (VALUES ('A',1,2),('B',1,2)),
     arrived(s,d,receipt) AS (
       VALUES ('A',1,'x'),('A',1,'x'),('B',1,'y'),
              ('B',1,'z'),('B',1,'w')
     ),
     got AS (
       SELECT s,d,count(DISTINCT receipt) AS n
       FROM arrived GROUP BY s,d
     )
SELECT d.s, d.n AS expected, coalesce(g.n,0) AS actual,
       max(d.n-coalesce(g.n,0),0) AS missing
FROM due d LEFT JOIN got g USING(s,d)
ORDER BY d.s;
```

```text
s | expected | actual | missing
A | 2 | 1 | 1
B | 2 | 3 | 0
```

两个 `x` 是同一回执的重复投递。按非空回执号去重以后，甲只交了一份。乙有三份，合起来仍有四份。每家店先算各自欠多少，负数截到零，再汇总，就能保住甲的缺口。乙多交的那份可以另列出来查。

若把乙的第三张回执改成第二张的重复投递，乙的实际份数会降到二，甲的缺口仍然是一。若把那张回执改成甲的新回执，缺口就该消失。测试时两次变动都只改一行，区别在于有没有填到那个空位置。

这个结果还有一点说不清。即使某家店有两张不同回执，也可能两份都是早班。若业务要追到班次，就得补回班次标识。回执数量只能给催交人员一个缺口下限。

## 收到之后还有一道审核

假如日报由店员提交，财务审核，系统记录通过为一、驳回为零、待审为空值。有人写了“找不到驳回记录的门店”，准备给它们发全员通过的通知。看这三家店。

```sql
WITH shop(s) AS (VALUES ('A'),('B'),('C')),
     audit(s,ok) AS (VALUES ('A',1),('B',NULL))
SELECT s,
       NOT EXISTS (SELECT 1 FROM audit a
                   WHERE a.s=shop.s AND a.ok=0) AS no_failure,
       EXISTS (SELECT 1 FROM audit a WHERE a.s=shop.s)
       AND NOT EXISTS (SELECT 1 FROM audit a
                       WHERE a.s=shop.s AND a.ok IS NOT 1) AS all_ok
FROM shop ORDER BY s;
```

```text
s | no_failure | all_ok
A | 1 | 1
B | 1 | 0
C | 1 | 0
```

没交表的丙和等审核的乙都没有驳回记录。普通比较碰到空值，`ok=0` 无法成立，取反也不会让未知变成通过。右边明确要求至少有一条记录，并排除任何不等于一或为空的结果。

如果同一份表先被驳回又改到通过，还得先确定看哪一次审核。要查历史上发生过的驳回，可以保留两条记录。要查现在是否已经办结，得在每个班次里按审核时间和可决胜的流水号排好序，只留下最新的一条。否则财务刚点完通过，旧驳回依旧会拦住结清。

最后一列只说明现有记录全部通过。若甲只交了早班，早班碰巧审核通过，它也能拿到一。真要结清这一天的账，得拿应交清单逐项查有没有对应的有效通过记录。这样催交通知上写的是缺哪个班，退回通知上写的是哪份表需要重填。

## SQLite 参考资料

[SELECT 的连接、集合与排序](https://www.sqlite.org/lang_select.html)、[表达式和类型转换](https://www.sqlite.org/lang_expr.html)、[聚合函数与空值](https://www.sqlite.org/lang_aggfunc.html)。
