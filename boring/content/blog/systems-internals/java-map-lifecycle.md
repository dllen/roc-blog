---
title: "ConcurrentHashMap 里的计数器加了，为什么查表还是零？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "计数器明明加到一，按原键查表却读到零。让一次换期落在取值和递增之间，观察并发映射里旧引用的去向。沿着这次换期继续追查首笔更新、异常回滚和到期删除，判断什么时候该把日期也写进键。"
tldr: "ConcurrentHashMap 能原子地更新一个键的映射。已经取出的对象可以继续变化。需要按发生时间记账时，得让键或更新规则识别所属时段。"
taxonomies:
  tags: ["Java", "并发编程", "并发容器"]
keywords: ["ConcurrentHashMap","LongAdder","compute","merge","条件删除"]
slug: "java-map-lifecycle"
draft: false
---

ConcurrentHashMap 里的计数器加了，为什么查表还是零？假设有一份按页统计的访问日报。记录请求的线程拿到了首页计数器。午夜一到，定时任务把首页那一项换成新的计数器。请求线程这才执行加一，没遇见任何错误。

要查这笔访问，可以从一个很小的细节入手。报表程序拿首页这个键去查，记录请求的线程手上却已经有一个对象。午夜之后，它们还在读写同一个东西吗？

## 留下昨天的计数器

`LongAdder` 用来累加数字。`computeIfAbsent` 在键还没有值时调用传入的函数构造计数器，有值时直接返回现有的那一个。下面保留它的返回值，等换期后再加一。同时做另一份统计，把数值本身存在表里，等到加一的那一刻才用 `compute` 读取当前值并更新。

两份统计都从零起算，清零那一步特意保留下来，便于调换顺序做对照。将代码存成 `Demo.java`，用 JDK 25 运行 `java Demo.java`。按顺序执行各次调用，两个计数器读数时都没有并发写入。

```java
void main() {
    var hits = new ConcurrentHashMap<String, LongAdder>();
    var yesterday = hits.computeIfAbsent("home", k -> new LongAdder());
    var counts = new ConcurrentHashMap<String, Long>();
    counts.put("home", 0L);

    hits.put("home", new LongAdder());
    long closed = counts.put("home", 0L);
    yesterday.increment();
    counts.compute("home", (k, n) -> n == null ? 1L : n + 1);

    IO.println(yesterday == hits.get("home"));
    IO.println(yesterday.sum());
    IO.println(hits.get("home").sum());
    IO.println(counts.get("home"));
    IO.println("closed=" + closed);
}
```

```text
false
1
0
1
closed=0
```

第一行就能排除“加一没生效”的猜测吗？还不够。它只说明旧引用和表中现在的引用指向两个对象。第二行才证明那次递增成功了。拿首页这个键重查，第三行看到的是今天刚创建的计数器，自然还是零。

如果昨天的报表在换期时已经抄完，就会发生一件挺麻烦的事。昨天抄到零，今天查到零，两天合起来少一次。哪怕拿到旧对象就能看到正确数字，报表程序也未必有机会再去读它。这里故意让所有操作依次完成，避开了另一个容易混淆的问题，即并发写入期间 `LongAdder.sum()` 无法给出某一瞬间的精确快照。

## 第四行的 1 算哪天

`compute` 把取出旧值、算出新值和更新这个键的映射放在一次原子调用中。假如清零也在同一张表上对同一个键操作，它只能排在这次更新之前或之后。例子里清零在前，第四行的 1 记到今天。第五行是 `put` 在清零时交回的昨天总数。把程序中 `counts.compute` 那行移到 `long closed` 上面，今天就会是 0，昨天是 1。这样接住 `put` 的返回值，可以避免分开查表和置零之间再插入一次递增。这里保证了表里已有记录，若允许删键，还要处理 `put` 返回 `null` 的情况。

这能满足按实际入账时刻切分的要求。可日报如果按访问发生时间统计，昨晚发起、今天才完成记账的访问仍然属于昨天。换成 `compute` 后，数字保住了，日期却错了。

此时可以把键改成“日期加页面”，日期从事件时间按统一时区换算。一条迟到的访问会找到昨天的键。至于昨天的报表是否还允许改动，得另定截止时间。若旧键已经删了，示例里的 `n == null ? 1L` 还可能给昨天重新开一份只包含这一次访问的记录。

那 `computeIfAbsent` 取出计数器再加一还有用吗？若每个日期的计数器一经创建就留在原处，直到所有写入者都退出才结算，取出之后再加一完全说得通。查一个现成系统时，沿着删除和替换的代码看一遍，确认清理线程是否可能赶在最后一次加一之前换掉对象。把 `LongAdder` 换成另一个能原子递增的计数器，仍拦不住这次替换。

## 键消失以后，第一笔怎么写

把计数写成一次调用很方便。比如 `merge(key, 1L, Long::sum)`，缺失时填入 1，已有值时才执行加法。单次累加看不出差异。换成批量上报，要求每个页面最多记 10 次，试着只在合并函数里加这个限制。

第一次上报 12 次时，键不存在，12 直接入表。第二次多报 1 次，合并函数才有机会把 13 限制为 10。于是访问增加，计数反倒下降。若首笔同样受限，用 `compute` 把缺失当作零，初次和后续都执行限制。例子只算小整数，大批量累加还要在求和前检查溢出。

如果撤销误报后计数归零，业务还要求移除这一项，计算函数应返回 `null`。返回数值 0 会在表里留下一条记录。这个区别会影响下一笔是否走初次写入的分支。

现在考虑另一种失败。假设表里存着可变的明细列表，更新函数追加一条明细后才发现日期过期，抛了异常。文档说映射保持不变，重新查表却能看到新明细。因为键依然指向原来的列表，刚才的追加已经修改了它。可以在独立副本上改动和校验，成功才返回新值。如果会修改列表元素内部的字段，连这些元素也要隔离。

`compute` 的回调要短，执行期间其他更新可能等待。回调本身也不能修改这张表。把报表写入和远程通知塞进去，还会留下另一笔难以撤销的副作用。

## 等到清理通知终于到达

假设清理任务记得某页计数为零，等它执行时，这个键已经换到下一期，碰巧又是零。`remove(key, 0L)` 虽然把判断和删除合成一次操作，仍能删掉新一期。它按值相等判断，两个零之间隔了多久，无从得知。

若需要在同一个键上轮换，可以让不可变的值同时包含期号和次数。清理时用上次保存的整份值做条件删除。哪怕两期都没来过访客，期号不同也足以挡住旧通知。若还要求本期内任何一次更新都能让旧通知失效，期号就不够了，连同一期内的更新也要分配新的版本。

## Java 25 API

[ConcurrentHashMap](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html) · [ConcurrentMap](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ConcurrentMap.html) · [LongAdder](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/atomic/LongAdder.html)
