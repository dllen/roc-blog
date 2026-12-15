---
title: "SQLite 把结果倒过来，哪条测试该失败？"
date: 2026-12-13
draft: false
extra:
  update_date: 2026-12-13
description: "同一张拣货表既用来算备货量，也用来决定下一张工单。用 SQLite 的顺序扰动开关跑两次查询，看看列表比较怎样误报、集合比较怎样漏报，以及为什么两条不同的工单恰好都写着 A，会让错误的队列通过测试。"
tldr: "备货看每种商品出现几次，派单看具体工单和优先级。改变返回顺序，可以暴露测试多管了什么，又漏掉了什么。"
taxonomies:
  tags: ["SQLite", "SQL", "软件测试"]
keywords: ["reverse_unordered_selects", "ORDER BY", "多重集", "查询测试"]
---

仓库里有三张拣货单，每单只拣一件。数字越小越急，同样急的先派编号小的。

| 单号 | 商品 | 优先级 |
|---|---|---|
| 1 | A | 2 |
| 2 | A | 1 |
| 3 | B | 1 |

测试里有一句 `assert items[0].sku == "A"`。它能抓住先派 B 的错误。要是程序先派了 1 号单呢？

这条断言依然会通过。今天该先做的是 2 号单，两张单子上碰巧都写着 A。

给这个例子再添一个读者。备货员也要用这三行数据，只想知道把多少件 A 和 B 装上推车。派单员嫌刚才的断言太宽，备货员看它却嫌太严。先推过来一箱 B 有什么关系？

## 先让查询换个顺序

SQLite 有个很适合拿来做测试的开关 [reverse_unordered_selects](https://www.sqlite.org/pragma.html#pragma_reverse_unordered_selects)。打开它，大部分没有指定排序的查询会把输出顺序反过来。可以在同一连接里对同一份数据跑两遍，只改这一个条件。

用带有该开关的 SQLite 和 Python 标准库就能做这个实验。这里把无排序的结果交给备货员，把明确排过序的结果交给派单员。程序也会读回开关值，免得实际没开启却以为测过了。

```python
import sqlite3
from collections import Counter

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE pick(id INTEGER PRIMARY KEY, sku TEXT, priority INTEGER);
INSERT INTO pick VALUES (1,'A',2), (2,'A',1), (3,'B',1);
""")

def read(order=""):
    return list(db.execute("SELECT id, sku FROM pick" + order))

for flag in ("OFF", "ON"):
    db.execute("PRAGMA reverse_unordered_selects = " + flag)
    assert db.execute("PRAGMA reverse_unordered_selects").fetchone() == (int(flag == "ON"),)
    rows = read()
    queue = read(" ORDER BY priority, id")
    print(flag, rows, queue)
    assert Counter(sku for _, sku in rows) == {"A": 2, "B": 1}
    assert queue == [(2, "A"), (3, "B"), (1, "A")]

db.close()
```

在 SQLite 3.55.0 上运行，两条业务断言都通过了。把程序打印的每行记录简写成“单号 + 商品”，差别很明显。

| 开关 | 无排序 | 按优先级、单号排序 |
|---|---|---|
| OFF | 1A、2A、3B | 2A、3B、1A |
| ON | 3B、2A、1A | 2A、3B、1A |

如果派单程序直接拿无排序结果的第一行，开关关着时会派出 1 号，开着时会派出 3 号。**两个答案都错了，原先那句只检查商品的断言却会放过其中一个。**

这也解释了为什么“开关前后结果相同”还不够。即使两次都给出 1 号，它也不该排第一。正确答案得从那条派单规则推出来。

## 一种常见的修补会把数量也抹掉

备货测试如果直接比较商品列表，第二次就会因为 B 跑到前面而报警。于是有人可能想把两边都转成集合，忽略排列顺序。

试着把输入改坏一点。假设一次关联查询漏了第二件 A，却多出一件 B。

| 输入 | 行数 | 去重后的商品 | 推车上实际装了什么 |
|---|---|---|---|
| A、A、B | 3 | A、B | A 两件，B 一件 |
| A、B、B | 3 | A、B | A 一件，B 两件 |

连行数和集合一起检查，也看不出少装了一件 A。代码里的 `Counter` 统计每种商品出现的次数，数学上叫多重集。它允许行交换位置，同时保留了重复出现的次数。

再换一种错误。2 号单消失，1 号单重复出现。备货员算出来仍然是两件 A、一件 B。假如这份清单还要用于逐单核销，就得再核对单号出现的次数。这里的关键是先说清楚“一件”指的是一件货，还是一张单。

## 到底要排到多细

回到派单。按优先级排序只能把 2 号和 3 号放在 1 号前面。根据 SQLite 的 [SELECT 排序规则](https://www.sqlite.org/lang_select.html#orderby)，如果两行在所有排序表达式上的值都相等，它们之间的顺序仍未定义。题目规定同级看单号，所以查询补上了唯一的 `id`。

现在让仓库改一条规定。同样急的单子可以就近拣，谁先谁后都行。昨天那句要求完整序列等于 2、3、1 的断言，今天会把合理的 3、2、1 判错。

新测试可以同时检查两个条件。三个单号各出现一次，且按出队顺序查回的优先级依次为 1、1、2。这样交换头两张单仍能通过，把 1 号插进它们中间就会失败。若接口只承诺给出下一张单，验收条件还可以缩小到首张单号属于 2、3 之一。

这个开关也有盲区。SQLite 文档说明有些查询计划不容易反转。对带有排序但仍会并列的查询，也别指望它替你枚举同分时的排列。想检验这种情况，直接给消费结果的函数喂两份同级互换的输入，再喂一份让低优先级插队的输入。前两份该不该同样通过，取决于仓库到底采用哪条规定。
