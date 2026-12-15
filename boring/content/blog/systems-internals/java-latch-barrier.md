---
title: "Java 并发同步工具怎么选？看一个人超时后谁还能继续"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "同样只差一人到齐，等待方超时后，迟到者有时可以正常收尾，有时只能收到屏障破裂异常。用一组 Java 对照实验判断谁在等待、通知能否重复、成员退出怎样计数，以及为什么失败的申请不能归还许可。"
tldr: "观察者可以单独放弃等待时用一次性闩锁。成员必须同进同退时考虑循环屏障。阶段人数变化看 Phaser，限制同时占用的资源看 Semaphore。"
taxonomies:
  tags: ["Java", "并发编程", "并发同步工具"]
keywords: ["CountDownLatch","CyclicBarrier","Phaser","Semaphore"]
slug: "java-latch-barrier"
draft: false
---

Java 并发同步工具怎么选？想象两份文件到齐才能生成一张对账单。左边那份已经传完，右边那份迟迟没到。等了三十秒，页面请求超时。这时右边文件才传完，今天的对账单还该不该生成？

如果页面只是来查进度，关掉它不应影响后台。如果两边各有一个程序拿着临时数据，任一方等不及就会丢弃自己那份，迟到者继续汇总就会缺半张表。部署前把这两种结果分清，比出故障时猜要多等几秒有用得多。

## 让第二位到达者报出结果

`CountDownLatch` 是一个只能减到零的计数器，常叫闩锁。完成工作的一方调用 `countDown()`，等结果的一方调用 `await()`。计数到零，等候的人都可以通过。`CyclicBarrier` 则让一组成员彼此等待，每个人调用 `await()` 既表示自己到了，也等其余人到。正常凑齐后，屏障可以接着用于下一轮。

下面把等待预算设为零，保证第一次等待发生时另一方还没到。一个线程就能按顺序模拟这几次调用。把代码保存为 `Demo.java`，用 JDK 25 执行 `java Demo.java`。

```java
void main() throws Exception {
    var files = new CountDownLatch(2);
    var seen = ConcurrentHashMap.<String>newKeySet();
    for (var name : List.of("A", "A", "B")) {
        if (seen.add(name)) files.countDown();
        IO.println(name + " ready=" + files.await(0, TimeUnit.SECONDS));
    }

    var workers = new CyclicBarrier(2);
    try {
        workers.await(0, TimeUnit.SECONDS);
    } catch (TimeoutException ex) {
        IO.println("first timed out");
    }
    try {
        workers.await(0, TimeUnit.SECONDS);
    } catch (BrokenBarrierException ex) {
        IO.println("second found broken barrier");
    }
}
```

```text
A ready=false
A ready=false
B ready=true
first timed out
second found broken barrier
```

开头两次 `false` 只说明检查时还有文件没齐。第二次是 A 的回调重发，集合里已有 A，没有人再给计数器减一。B 到达后，第三次检查通过。换成第四个页面来查，依然能通过，查看结果不会消耗这份就绪状态。

后两行值得连起来看。第一个成员收到 `TimeoutException`，它在队友到齐之前放弃了等待。这一轮随之破裂。第二个成员到达时，连等待预算都用不上，它看到的是 `BrokenBarrierException`。排查时如果只收集了迟到者的异常，得回去找同一轮里最早结束等待的成员。

## 哪两份文件算齐

去掉程序里的 `seen.add(name)` 判断，每次回调都扣一下，输出的第二行会变成 `true`。计数器知道有人报告了两次，看不出这两次都来自 A。示例把输入限制在 A、B 两种名字。真实入口还得核对名单，否则多传一个陌生的 C 也能让计数提前归零。

假如明天的 A 比今天的 B 更早上传，按文件名去重也有麻烦。把日期和文件名放在一起当作标识，按日期分别建计数器与预期名单，重传才不会挤占另一天的位置。并发回调可用示例里的集合，让首次添加成功的那次调用负责扣减。如果同名文件可能更新，就要确认预期的是哪一版。重放当天 A 的旧版本，即使第一次见到这个编号，也不该算所需版本到达。写入结果的工作应在报告完成之前做完。

还有个问题得留给业务决定。解析失败的文件是否算“到齐”？如果页面在等两份解析结果，失败也要保存错误并通知一次，页面看完两个结果再决定是否生成报表。如果要求两份都成功，失败时又没人负责重试，只扣成功次数的方案会让后台永远等下去。

## 失败的是这一轮，还是一位成员

屏障可以附带一个动作，例如最后到达的成员负责合并两份临时数据。即使两人都到了，合并动作抛错也会打破屏障。此时要一起作废两份临时数据，屏障的失败方式正好符合预期。若动作只是顺手统计耗时，让统计故障阻止整轮对账就不划算了。

`reset()` 能恢复屏障的初始状态，缺席的成员却不会自动回来。旧任务如果还在赶来，就可能误入新一轮。出错后可以等上一轮全部退出，或让新任务持有新屏障，隔开两轮数据。

若退出是计划之内的事，换个例子。两个成员都要参与第一轮校验，第二轮只需其中一位生成报表。用 `Phaser(2)` 登记两人，留下的一位调用 `arrive()`，离开的那位调用 `arriveAndDeregister()`，后一次调用既算本轮到达，又把下一轮的人数减到一。这里还有一个容易写错的先后关系。留下的成员执行完 `arrive()` 就能继续跑，并没有等队友退出。若它必须等校验完成才可写报表，可以一开始就用 `arriveAndAwaitAdvance()` 代替那次 `arrive()`。已经报告过到达的成员则应保存返回的阶段号，调用 `awaitAdvance(阶段号)`，避免在同一轮里多报一次。

默认规则下，最后一人也注销会触发终止，下一批工作可以新建一组。

## 导入名额为什么不能这样数

对账完成后，下载报表可能还有个限制，同一时间只允许一人占用导出设备。闩锁一旦开放，所有请求都能通过。这里用一个初值为 1 的 `Semaphore` 更贴切，借走唯一的许可，其他人就得等归还。

甲借到了设备，乙调用 `tryAcquire()` 失败。若乙在清理代码里照常 `release()`，丙就能在甲使用设备时拿到一张凭空多出的许可。信号量允许跨线程归还，所以申请成功之后才该进入负责释放的 `try/finally`。一个导出任务要同时占两台设备时，可用 `tryAcquire(2)` 一次申请，失败不会先扣走一台。

假设还需要给排队的人展示数字，`availablePermits()` 就是查看那一刻的余额。乙看到 1 后，丙可能先申请成功。只有借到设备的请求才有权启动导出。

同一个导入页面会用到两种等待。关掉页面，后台仍要收齐文件。取消导出，则要等设备实际停下来，才能把许可还给下一位。

## Java 25 API

[CountDownLatch](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CountDownLatch.html) · [CyclicBarrier](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CyclicBarrier.html) · [Phaser](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Phaser.html) · [Semaphore](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Semaphore.html) · [ConcurrentHashMap](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html)
