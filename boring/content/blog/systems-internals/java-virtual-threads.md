---
title: "虚拟线程还在写文件，为什么监控显示零？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "后台写盘改用虚拟线程，监控名单里找不到这项工作，测试里直接调用 run 也没有动静。借两个闩锁把同一条线程停在任务中间，分开验证它有没有开始、监控能看到谁，以及主流程何时可以退出。"
tldr: "线程组枚举只列平台线程。虚拟线程不会阻止虚拟机关闭，退出前要等具体任务交出写入结果。"
taxonomies:
  tags: ["Java", "并发编程", "虚拟线程"]
keywords: ["Java 虚拟线程","ThreadGroup.enumerate","Thread.run","守护线程"]
slug: "java-virtual-threads"
draft: false
---

虚拟线程还在写文件，为什么监控显示零？假设一个批处理程序约定，名字以 `save-` 开头的线程负责保存数据。主流程枚举线程组，发现名单里没有这样的线程，就打印“所有文件已保存”并退出。

迁到虚拟线程以后，同一份名单在写盘开始之前、写到一半、写完之后，都可能一片空白。要证明中间那次确实漏报，光把文件换大、给线程起个醒目的名字还不够。总有人会问，是不是取名单的时候文件恰好写完了？

## 请写入者停在半路

这里把文件操作换成两个信号。`entered` 由工作线程打开，告诉主线程“我已经进来了”。`release` 由主线程打开，工作线程等到它才能离开。它们都是一次性的闩锁，初值为一，`countDown()` 把计数减到零，调用 `await()` 的一方才能正常通过。

顺便做一次启动对照。在调用 `start()` 之前，直接调用虚拟线程对象的 `run()`。如果这一步真的进入了任务，主线程就会走到第二道闩锁前，没人能替它开门。JDK 25 对这种调用有明确规定，程序能继续往下走。

将程序保存为 `Demo.java`，用 JDK 25 运行 `java Demo.java`。

```java
void main() throws InterruptedException {
    var entered = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var writer = Thread.ofVirtual().name("save-1").unstarted(() -> {
        entered.countDown();
        try {
            release.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    });
    writer.run();
    IO.println("before=" + writer.getState() + " gate=" + entered.getCount());
    writer.setPriority(Thread.MAX_PRIORITY);
    writer.start();
    try {
        entered.await();
        Thread[] list = new Thread[64];
        int n = writer.getThreadGroup().enumerate(list);
        boolean found = Arrays.asList(list).subList(0, n).contains(writer);
        IO.println("alive=" + writer.isAlive() + " listed=" + found);
        IO.println("daemon=" + writer.isDaemon() + " priority=" + writer.getPriority());
    } finally {
        release.countDown();
        writer.join();
    }
    IO.println("after=" + writer.getState());
}
```
```text
before=NEW gate=1
alive=true listed=false
daemon=true priority=5
after=TERMINATED
```

第一行有两个证据。`NEW` 说明这条线程尚未启动，闩锁计数仍为一，说明连任务体的第一句也没执行。只看前一个证据会漏掉一种情况。把一份 `Runnable` 交给普通的 `new Thread(task)`，直接调用那个平台线程对象的 `run()`，任务会在调用者身上执行，线程对象照样能保持 `NEW`。不要在这段带闩锁的程序里直接做这个替换，否则主线程会等自己开门。

如果单元测试只想核对生成的文件内容，可以直接调 `task.run()`。要验证换线程后的行为，就让测试走到 `start()`，像上面那样等一个来自任务内部的信号。

## 这回连线程组都没找错

第二行打印时，`entered.await()` 已经返回，`release.countDown()` 还在后面。没有其他线程来中断写入者，它得留在任务里。即使它在发完第一个信号后还没来得及调用第二个 `await()`，这个推断也成立。

程序特意从写入者自己取得线程组，还用对象身份去查名单，消除了查错组和同名的干扰。活着却没上榜，原因在 `ThreadGroup.enumerate` 的收录范围。它只枚举活跃的平台线程。把数组扩到原来的十倍，虚拟线程也进不去。

反过来，查找平台线程时也得小心。数组太小会丢掉放不下的部分。返回数量刚好等于数组长度时，你无法区分“刚好装下”和“后面还有”。即使数组够大，枚举期间也有人在启动或退出。靠每秒扫一次名单，两个采样点之间完成的短任务可能一次也不会出现。

## 最后一份文件由谁等

第三行里的 `daemon=true` 会影响主流程的退出条件。虚拟线程固定为守护线程。程序里最后一条已启动的非守护线程结束时，虚拟机就可以开始关闭。即便写入者还活着，它也留不住进程。在启动前尝试 `setDaemon(false)` 也会抛出 `IllegalArgumentException`。

另一个设置更安静。刚写进去的是最高优先级，读回来仍是普通优先级 5。虚拟线程忽略合法范围内的优先级设置。若有一份文件必须赶在别的文件前面交付，得在分配写入名额前决定谁先取到名额。队列里换个次序也没法叫已经开始的写入给它让位。

回到开头的批处理程序。假设它只收到了三份文件，提交时留下三份任务的 `Future`，停止接收新的工作后逐一调用 `get()`。任务的返回点放在写完并成功关闭文件之后。若任务抛错，`get()` 会抛出 `ExecutionException`。若任务已经取消，等待者会收到 `CancellationException`。这两种情况都记下对应的文件名，继续核对其余文件。有等待期限时，没能在期限内确认的文件单独列出来。这样退出前可以明确说出，哪一份文件还缺确认。

如果只想知道示例中的线程结束没有，最后那次 `join()` 已经够了。程序没有真的写文件，也没让虚拟机在工作中退出。要让开头的监控也派上用场，可以把统计单位换成文件。

例如把状态分成未提交、已提交待确认、成功、失败和取消。假设两份成功，一份被拒绝，等待确认的数量已经归零，依旧有一份需要处理。提交遭到明确拒绝时就要登记失败，指望写入者在退出前登记，恰好会漏掉这份没有启动的工作。

重试又会改变一次统计口径。同一份文件第一次失败，第二次成功，尝试记录里有两个结果，交付清单里只有一个文件。要判断这一批能不能交付，就拿批次里的文件逐个核对最终结果。

## Java SE 25 参考资料

[Thread 的运行方式和虚拟线程属性](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)、[ThreadGroup 的枚举范围](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/ThreadGroup.html)、[CountDownLatch 的等待条件](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CountDownLatch.html)、[Future 的结果](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.html)。
