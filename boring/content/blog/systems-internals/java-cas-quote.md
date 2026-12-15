---
title: "Java 原子操作能认出改过又改回的报价吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "一份报价被撤回又恢复，旧请求提交时金额和币种都对得上。用同一段 Java 程序比较分两次取值、保存原引用和连同版本提交的结果，区分读到整份报价、按现价成交和要求期间从未变更的三种约定。"
tldr: "一次取出不可变报价能读到同一版。要拒绝中途撤回过的报价，还得把发布代次纳入提交条件，保证旧请求有效期内代次不重用。"
taxonomies:
  tags: ["Java", "并发编程", "原子操作"]
keywords: ["AtomicReference","AtomicStampedReference","CAS","ABA 问题","不可变快照"]
slug: "java-cas-quote"
draft: false
---

Java 原子操作能认出改过又改回的报价吗？假设你在页面上看到一张 10 元的报价，提交前商家把它换成了 12 美元。发现配错了币种，商家又把原来那张 10 元的报价放了回去。你点确认时，页面和后台显示的价格完全一致。

如果约定“按提交时的现价买”，这单有理由继续。如果条款写的是“撤回即失效”，哪怕只撤回了一秒，也得请你重新确认。两条规则在调价前后都很好测，偏偏在恢复原价时给出了相反的答案。

## 一张从没发布过的报价

先看调价途中另一位读者的页面。程序把金额和币种分开存进两个原子变量。写入方把金额从 10 改到 12，正准备更新币种，读取方已经拿走了 12 和人民币。每个字段都读到了当时有效的值，组合起来却成了 12 元。

把两个字段装进 `Quote`，在一个 `AtomicReference` 上整体替换，写入方只需发布一次。这个例子里的金额是整数，币种是不可变的字符串，拿着旧对象就能一直读到旧值。可如果页面渲染金额时取一次报价，渲染币种时另取一次，调价恰好落在两次调用之间，仍会拼出从没发布过的 10 美元。

连着看两次读取和两次提交。`plain` 只保存报价，`stamped` 另外保存发布版本。两者经历相同的调价和恢复。把程序存成 `Demo.java`，用 JDK 25 执行 `java Demo.java`。用一个线程依次扮演读取者和发布者，可以把调价精确插在两次读之间。

```java
void main() {
    record Quote(int amount, String unit) {}
    var a = new Quote(10, "CNY");
    var b = new Quote(12, "USD");
    var next = new Quote(11, "CNY");
    var plain = new AtomicReference<>(a);
    var stamped = new AtomicStampedReference<>(a, 0);
    int[] version = new int[1];
    var saved = stamped.get(version);
    var first = plain.get();

    plain.set(b);
    stamped.set(b, 1);
    IO.println(first.amount() + plain.get().unit());
    IO.println(first.amount() + first.unit());

    plain.set(a);
    stamped.set(a, 2);
    var copy = new Quote(10, "CNY");
    IO.println(copy.equals(first));
    IO.println(plain.compareAndSet(copy, next));
    IO.println(plain.compareAndSet(first, next));
    IO.println(stamped.compareAndSet(saved, next, version[0], 3));
}
```

```text
10USD
10CNY
true
false
true
false
```

前两行只差币种取自哪里。把 `first` 交给两个渲染函数就能让它们展示同一版，哪怕此时实际售价已经是 12 美元。**读到完整的一版，仍然可能读到旧版。** 要决定能不能更新，得看提交的那一次操作。

## 两次内容相同，为什么一次失败一次成功

设想后台要根据旧报价发布下一张 11 元的报价。`compareAndSet` 把比较和有条件的写入合成一次原子操作，通常简称 CAS。它要求调用者交出预期旧值和新值。对普通的原子引用，比较用的是 `==`。

第三行说明临时重建的 `copy` 和保存的 `first` 按字段相等。第四行却是 `false`，因为它们是两个对象。这次失败没有改动当前报价。第五行换回读取时保存的引用，就接受了新报价。商家恢复原价时特意放回了同一个 `a`，比较的两端于是指向同一个对象。

这段经历叫 ABA。起点和终点都叫 A，比较发生时已经看不到中间的 B。换一个实现，恢复原价时每次都新建对象，从不把任何旧对象放回去，第五行就会失败。这给进程内的设计留了一个简便选择。只要所有发布入口都遵守这条约定，旧引用本身就足以区分两次发布。把报价序列化发给浏览器，返回的字段却恢复不了那条引用。

## 把“撤回即失效”写进条件

最后一行里的 `saved` 和当前报价同样指向 `a`。区别藏在两次发布的编号里。`get(version)` 一次取出报价和版本，把版本 0 写进数组。提交时，引用仍然匹配，版本已经是 2。`AtomicStampedReference` 要求两项都对得上，于是拒绝了旧请求。

为什么专门传一个长度为 1 的数组？如果分别调用 `getReference()` 和 `getStamp()`，读者拿到报价 A 后，发布者有时间完成 A 到 B 又回到 A 的两次替换。读者随后取得版本 2，把最早看到的 A 配上最新的编号。提交条件全都匹配，撤回的事实又被漏掉了。即使字段从来不变，版本和报价也得当成同一份数据读。

这里的 1 和 2 都由示例显式填写。若另一个写入入口直接把编号也恢复到 0，最后一行就会成功。并发写入时，还得防止两个发布者根据同一个旧编号各自覆盖对方。可以让每位发布者用读到的那一对值做条件更新，失败就重新判断。版本字段只有 `int` 的取值范围，需要在仍有旧请求悬而未决时防止编号循环复用。

有个更小的选择也值得试。若所有发布都愿意新建对象，可以直接用一个不可变记录装下金额、币种和版本号。提交时核对传回的版本，随后用刚查到的完整记录作为 CAS 的预期引用。核对以后要是又发生了替换，原引用就会失配。这种写法很适合已经把版本随报价一起传输的接口。

碰到冲突，日志里也容易留下错证。普通引用的 CAS 失败后再查一次，商家也许已经换了第三次价。若要记录比较时看到的报价，`compareAndExchange` 会直接返回当时的引用，和传入的预期引用相同便表示成功。拿库存数字打个比方。预计 8 件，想扣成 7 件，提交时实际剩 6 件，紧跟着有人补到 10 件。`AtomicInteger.compareAndExchange(8, 7)` 返回 6，随后的 `get()` 读到 10。这个返回值只回答当次比较，找不回被覆盖的历史。

示例把提交简化为替换一张报价。若下单还要扣库存、写订单，这几步能否共同成功要另行保证，单个引用的更新管不到数据库里的两条记录。

回到那笔订单。若承诺按现价成交，收到旧报价后可以重新读取、核对金额和币种，再用刚读到的引用尝试提交。若承诺撤回即失效，重新读取版本并自动重试会替用户确认一张没看过的新报价。此时应把新报价和它的编号一起发回页面，等用户决定。

## Java 25 API

[AtomicReference](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/atomic/AtomicReference.html) · [AtomicStampedReference](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/atomic/AtomicStampedReference.html) · [AtomicInteger](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html)
