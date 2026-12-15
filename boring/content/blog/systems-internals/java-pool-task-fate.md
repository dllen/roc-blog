---
title: "线程池的队列空了，谁还在等结果？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "线程池饱和时，排队任务取消了还占着位置，新任务根本没入队，调用者却可能一直等不到通知。沿着三个任务的去向，对照静默丢弃和显式取消，再看移除包装、停机退回和淘汰队首时该检查哪一份结果。"
tldr: "队列记录等待执行的工作，Future 记录调用者能看到的结局。拒绝时要通知等待者，取消后还要按需回收队列空间。"
taxonomies:
  tags: ["Java", "并发编程", "线程池"]
keywords: ["Future","线程池拒绝策略","shutdownNow","DiscardPolicy","purge"]
slug: "java-pool-task-fate"
draft: false
---

线程池的队列空了，有个请求却一直等在 `Future.get()`。假如这时连工作线程都已退出，还要不要再多等几秒？

要判断等下去有没有用，得找出那份任务最后交到了谁手上。任务还在执行，结果就有机会回来。如果提交时它就被丢掉了，线程池里可能早已没有人知道调用者还在等。

## 把 A 留在执行中，给 B 和 C 各留一张回执

用一个只有一条工作线程的池子，队列只能容纳一项。A 得到这条线程，在闩锁前等待。B 随后占住唯一的排队位置。轮到 C，线程池既加不了线程，也放不进队列，只能把它交给拒绝处理器。

`submit` 给调用者的回执叫 `Future`。在这个普通的 `ThreadPoolExecutor` 里，`submit` 先把计算装进一个 `FutureTask`。这个对象有两种用途，工作线程可以调用它的 `run`，调用者也可以用它等结果。拒绝处理器收到的恰巧就是这份包装。要是处理器什么都没做就返回，`submit` 还会把回执交给调用者。

跑两遍，只改变拒绝处理器。第一遍静默丢弃，第二遍在原地取消。如果 C 已经结束等待，`isDone()` 应当为真。另一个看点在 B，取消它能不能马上给下一项腾出位置？将代码保存为 `Demo.java`，用 JDK 25 执行 `java Demo.java`。

```java
import java.util.concurrent.*;

void test(RejectedExecutionHandler handler) throws Exception {
    var release = new CountDownLatch(1);
    var queue = new ArrayBlockingQueue<Runnable>(1);
    try (var pool = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
                                          queue, handler)) {
        try {
            pool.submit(() -> { release.await(); return "A"; });
            var b = pool.submit(() -> "B");
            var c = pool.submit(() -> "C");
            IO.println("C done=" + c.isDone() + " cancelled=" + c.isCancelled());

            b.cancel(false);
            IO.println("B done=" + b.isDone() + " free=" + queue.remainingCapacity());
            pool.purge();
            IO.println("free=" + queue.remainingCapacity() + " C done=" + c.isDone());
            c.cancel(false);
        } finally {
            release.countDown();
        }
    }
}

void main() throws Exception {
    test(new ThreadPoolExecutor.DiscardPolicy());
    test((task, pool) -> {
        if (task instanceof Future<?> f) f.cancel(false);
        else throw new RejectedExecutionException();
    });
}
```
```text
C done=false cancelled=false
B done=true free=0
free=1 C done=false
C done=true cancelled=true
B done=true free=0
free=1 C done=true
```

第一遍的第三行回答了开头的问题。队列已经空了，C 仍未结束。即使现在放开 A，让线程去找下一份工作，它也找不到 C。程序在打印之后补了一次 `c.cancel(false)`，免得把这份回执悬在那里。删掉这一步，再来一次没有期限的 `c.get()`，就连释放 A 的 `finally` 都可能走不到。

第二遍拒绝处理器当场取消了 C。这时调用 `get` 会收到 `CancellationException`，于是有机会提示请求没有执行。不过，只看这个异常，分不清是用户主动撤回还是容量耗尽。需要反馈“请稍后再试”时，保留默认的 `AbortPolicy` 往往更直接。它在提交时抛出 `RejectedExecutionException`，调用者可以在这里记录拒绝原因，根本不会接到那张空回执。

## 已经取消了，为什么下一项仍然进不去？

看两遍都一样的 B。它没机会开始，取消成功后等待方已经能得到结局。工作线程仍被 A 占着，没人从队列里取走 B 的包装。要是在打印 B 的状态之后、调用 `purge` 之前提交 D，D 仍会被拒。

`purge()` 扫描队列，尝试清掉已经取消的任务。本例里没有别的线程来争这个空位，清扫后可以稳定观察到剩余容量变为 1。换成多个生产者同时提交，刚腾出的位置可能立刻又被占用。即使先查过容量，提交代码也要处理拒绝。

把这个顺序倒过来想，一份仍在排队的工作被人取走了，原来的等待方能不能收到消息？

| 换一个动作 | 离开队列的是谁 | 谁还有事要做 |
|---|---|---|
| 用 `remove` 撤下 B | 队列里要能匹配到 B 的包装 | 撤下成功后，持有回执的一方还要通知取消 |
| A 等待时调用 `shutdownNow()` | 退回列表里有尚未开始的 B | 停机方逐项核对退回任务，处理 B 的回执，另外检查 A 有没有退出 |
| 用 `DiscardOldestPolicy` 处理这次饱和 | 队首 B 被移出，线程池重试提交 C | 若要保留这种替换行为，就得另行通知等 B 的人 |

表中的三个情形各自从 A 占住线程、B 还没取消时开始。第一行若当初交给 `submit` 的是一个 `Runnable`，拿那个原对象去 `remove` 可能根本匹配不到。平常只想撤销请求，可以直接保存返回的 `Future` 并取消它。确实需要腾出位置时，再考虑清扫的开销。

再看表中最后一行。假设 B 和 C 都是同一张图的预览请求，C 对应用户刚改过的新尺寸，允许放弃旧预览。若队首刚好是一份导出请求呢？容量仍然只有一格，丢弃策略照样会替新预览挤掉导出。即便补上取消通知，这也违反了“只替换同一张图的旧预览”的约定。要按内容决定放弃哪项请求，就要在提交前保留图片编号和版本，把可以合并的请求认出来。

还有一种情况得单独看。假如队列里放了自定义的请求包装，拒绝处理器看到的可能只有一层 `Runnable`，调用者却在等业务代码另外创建的结果对象。这时，取消外层对象未必能通知里面的等待者。例子遇到不认识的包装就抛出拒绝异常，调用方还要把失败带回自己的那份结果。遇到嵌套包装，最好在提交时就把外层任务、业务回执和请求编号关联起来。

停机还有一个容易误判的地方。`shutdownNow()` 会尝试中断正在执行的 A。A 若不响应中断，停机调用返回后仍可能继续工作。退回清单只能帮你核对尚未执行的部分。

回头查开头那个一直在等的请求，最有用的证据是同一编号的提交和撤回记录。是当时就拒绝了，还是后来从队首被移走了？即使两种情况下看到的队列都为空，一次要去找拒绝处理器，另一次要去找把任务取走的人。

## 参考资料

- [Java SE 25 · AbstractExecutorService](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/AbstractExecutorService.html)
- [Java SE 25 · ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)
- [Java SE 25 · ThreadPoolExecutor.DiscardPolicy](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.DiscardPolicy.html)
- [Java SE 25 · ThreadPoolExecutor.DiscardOldestPolicy](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.DiscardOldestPolicy.html)
- [Java SE 25 · Future](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.html)
