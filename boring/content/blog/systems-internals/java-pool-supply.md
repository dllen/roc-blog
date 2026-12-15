---
title: "线程池里一个线程也没有，调大上限有用吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "线程池里一个工作线程都没有，既可能因为暂时没活，也可能因为任务已经排队，线程工厂却一直拒绝创建线程。用同一份排队任务检验调高上限和恢复工厂的差别，再看扩缩容时两个参数该先改哪一个。"
tldr: "看到零线程，先核对积压和线程创建结果。到达核心数后，能入队的任务通常不会触发继续扩容。"
taxonomies:
  tags: ["Java", "并发编程", "线程池"]
keywords: ["ThreadPoolExecutor","prestartAllCoreThreads","ThreadFactory","线程池扩容"]
slug: "java-pool-supply"
draft: false
---

线程池里一个线程也没有。假设这是一台刚启动的图片服务器，还没收到请求，这个数字很平常。十分钟后再看一眼，线程数仍然为零，最早提交的封面图已经在队列里等了九分钟，连解码的第一行日志都没出现。

打开配置，核心线程数是 2，最大线程数也是 2。把上限调到 4，能让那张图开始处理吗？

## 看一次启动过程里的三个零

`ThreadPoolExecutor` 把创建线程的工作交给 `ThreadFactory`。平常我们让工厂拿到任务后构造一条线程。这次给工厂装个开关，关着时它收到请求就返回 `null`。这样可以让已提交的任务一直留在队列里，直到我们主动恢复工厂。

下面用一段返回文件名的计算代表图片处理。请留意两处数字。`getPoolSize()` 数的是池里现有的工作线程，`prestartAllCoreThreads()` 尝试提前启动核心线程，返回这一次新启动的数量。

用 JDK 25，把代码保存为 `Demo.java`，执行 `java Demo.java`。

```java
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

void main() throws Exception {
    var enabled = new AtomicBoolean(false);
    ThreadFactory factory = r -> enabled.get() ? new Thread(r) : null;
    var queue = new ArrayBlockingQueue<Runnable>(4);
    var pool = new ThreadPoolExecutor(2, 2, 30, TimeUnit.SECONDS, queue, factory);
    try {
        IO.println("initial " + pool.getPoolSize());
        var image = pool.submit(() -> "cover.jpg");
        IO.println("queued " + queue.size() + " done " + image.isDone());

        pool.setMaximumPoolSize(4);
        IO.println("started " + pool.prestartAllCoreThreads()
                + " workers " + pool.getPoolSize());

        enabled.set(true);
        IO.println("started " + pool.prestartAllCoreThreads()
                + " workers " + pool.getPoolSize());
        IO.println("started " + pool.prestartAllCoreThreads()
                + " workers " + pool.getPoolSize());
        IO.println(image.get(5, TimeUnit.SECONDS));
    } finally {
        pool.shutdownNow();
    }
}
```
```text
initial 0
queued 1 done false
started 0 workers 0
started 2 workers 2
started 0 workers 2
cover.jpg
```

第一个零出现在构造之后。即使用默认工厂，新建的普通线程池也可以是空的。默认情况下，等第一份任务来了，线程池才去要线程。这个时点连工厂能否正常工作都还没检验过。

中间的零要和前一行合起来读。任务已经进了队列，提交方拿到了 `Future`，可以用它跟踪结果。现在主动要求启动两个核心线程，实际一个也没启动。就算上限多给了两个名额，每次请求创建线程还是只拿到 `null`。队列可以存下这张图，却没有谁能把它取出来。

最后一个零反倒说明这次无需再补。恢复工厂并触发一次预启动，池里已经有两条线程。第三次预启动没有增加线程，池大小仍然是 2。最末行取值用的是最开始那份 `image`，整个过程只提交了一次。若把这张图再提交一遍，恢复后就可能多做一份。

这里特意分开了恢复工厂和调用预启动两个动作。写入 `true` 只改变工厂下一次被调用时的行为。此时没有工作线程能去取队首，也没有新的提交来触发创建。假如省掉后两次预启动，主线程等五秒就会收到 `TimeoutException`。运维时修复工厂之后，可以用同样的方法验证已有积压能否自行消退，必要时主动启动线程，观察最早等待的那一项有没有进展。

## 工厂正常，为什么还会排队？

另做一个推演。工厂正常，核心数 2、上限 4，队列仍有 4 格。假定每项处理都很慢，连续提交期间没人做完，也没有别的提交者、取消或停机。

前两份任务各拿到一条新线程。第三份来了，线程池看到核心数已经达到 2，就先试着让任务入队。队列收得下。第四到第六份也如此。这时如果停下来观察，能看到两条工作线程和四份等待任务，还有两个允许创建的名额一直没用。

第七份到来，才第一次遇到满队列。只要工厂仍能给出线程，上限也允许，线程池就能加一条线程来执行这份新任务。这还带来一个容易漏掉的后果。假如把第七份换成一张很小的图，在前两份完成之前，它甚至可能已经返回结果。第三份先到，已经进了先进先出的队列，第七份却有机会先开始。队列内部的取出顺序管不到直接交给新线程的任务。

若队列始终能接收新任务，单独增加上限就很难缩短排队时间。想让四张图尽早并行处理，可以考虑把核心数也提到 4。先确认同时解码四张图时，内存和下游能承受这份并发。缩短队列也能让新增线程的条件更早出现，代价是到达上限后更早遇到拒绝。

## 两个参数要分两次改

从核心数与上限都为 2 改到都为 4，先调 `setMaximumPoolSize(4)`，再调 `setCorePoolSize(4)`。反过来，第一次调用就会要求核心数 4 大于当前上限 2，得到 `IllegalArgumentException`。从 4 缩回 2 时，先降核心数，才能再降上限。多出来的工作线程可以等到空闲时退出。

如果有两个地方都能改参数，就得把这两步放到同一个更新流程里，避免交叉写入。中途出错时重新读两个值，确认哪一步已经生效。

回到那张卡住的图片。线上先对照一段时间内的队列长度、池大小和任务入口计数。连续有积压却一直没有线程，再检查工厂有没有返回空值或抛错。程序只演示了返回空值，抛异常时连提交方法能否正常返回都要另查。若已经有线程，却仍迟迟不见任务开始，还要看线程正在做什么。

例如，每条线程都要先加载一份解码字典。预启动返回 2，只够说明两条线程启动了。要等字典可用再放行流量，就让每条线程在加载完成后报告成功或失败，给这个等待设一个期限。连续提交两份很快的探测任务也不够，空闲的同一条线程可能把两份都做完。

## 参考资料

- [Java SE 25 · ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)
- [Java SE 25 · ThreadFactory](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadFactory.html)
