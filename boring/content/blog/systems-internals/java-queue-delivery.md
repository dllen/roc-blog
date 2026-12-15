---
title: "阻塞队列装满了，抛错的那批任务能整批重投吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "三条导入任务遇上两格阻塞队列，批量添加已经抛错，消费者却拿走了两条。比较按条入队与按批交付的处理结果，判断重投要查哪份记录，说明优先级排序、结束标记和处理回执怎样改变收尾方式。"
tldr: "批量添加抛错可能留下已入队的任务。按投递结果记录接收情况，要求整批接收时可把一批封成一个元素。已接收和已处理需要各自的凭据。"
taxonomies:
  tags: ["Java", "并发编程", "阻塞队列"]
keywords: ["BlockingQueue","ArrayBlockingQueue","addAll","LinkedTransferQueue","结束标记"]
slug: "java-queue-delivery"
draft: false
---

阻塞队列装满了，三条任务一起交给 `addAll`，调用抛出容量异常。你打算等队列空下来，再把这三条推一遍。两秒后监控正好显示队列长度为零。现在重投，能保证每条只执行一次吗？

光凭这两条消息还做不了决定。假设有个消费者正在工作，队列空既可能因为一条都没进去，也可能因为进去的任务已经被它取走了。只要找到一条曾经进去过的任务，就能推翻“抛错意味着整批都得补”的推断。

## 把队列缩到两格

用 `ArrayBlockingQueue` 做个实验，容量固定为 2，按进入队列的先后顺序取出。第一只队列一次装一条，第二只容量也为 2，一次装一份清单。`poll()` 模拟消费者取走一项，没有可取的元素就返回 `null`。把下面的程序保存为 `Demo.java`，用 JDK 25 运行 `java Demo.java`。

```java
void main() {
    var jobs = List.of("A", "B", "C");
    var rows = new ArrayBlockingQueue<String>(2);
    try {
        rows.addAll(jobs);
    } catch (IllegalStateException full) {
        IO.println("full");
    }
    IO.println("taken " + rows.poll() + " " + rows.poll());
    IO.println("left " + rows.size());

    var batches = new ArrayBlockingQueue<List<String>>(2);
    IO.println("accepted " + batches.offer(jobs));
    IO.println("free " + batches.remainingCapacity());
    IO.println("taken " + batches.poll());
}
```

```text
full
taken A B
left 0
accepted true
free 1
taken [A, B, C]
```

前三行把监控漏掉的那一段补上了。A 和 B 已经进了队列，添加 C 的时候才出错。消费者取走 A、B，队列回到空状态。假如消费者已经为 A 发过一次通知，整批重投又会给它一次发送机会。

`BlockingQueue` 对批量操作留了余地，除非具体实现另有说明，`addAll` 可以在只加入部分元素后抛出异常。这里刻意让消费者在异常后才开始取。如果允许边加边取，中途腾出来的位置甚至能让 C 进去。**不能把“两格”当成这批任务中前两条必定成功的凭据。**

## 从哪一条继续投

如果调用者关心每一条任务，最直接的做法是逐条调用 `offer`。在这个有界队列上，容量不足时它立即返回 `false`。把每次成功的编号记下来，遇到第一次失败就停。在单个生产者按顺序提交、没有中途崩溃的前提下，可以从那条失败的任务继续，前面已经接收的留给消费者。

为什么不用 `remainingCapacity()` 提前算好一批能放几条？还剩一格时，甲看到 1，乙也能看到 1。乙抢先放入，甲的 `offer` 仍会失败。若允许等空位，有等待期限可以用带超时的 `offer`，愿意一直等可用 `put`。这两种等待都可能被中断，负责收尾的代码要保留尚未交出的部分。

还有一种要求是“当下就得有人接手”。换用 `LinkedTransferQueue` 的 `tryTransfer(job)`，现场没有等待接收的消费者时会返回 `false`，任务不会留在队列里。这和同一队列上的普通 `offer` 差别很大，后者能让稍后上线的消费者取到任务。直接交付成功也只能证明有人接了，发通知究竟成没成，要看接收者的处理结果。

把这三条的处理记录摆在一起看。假设记录可靠，任务不会丢在进程重启中，且还有消费者正在工作。

| 任务 | 生产者记录 | 消费者记录 | 此刻的动作 |
|---|---|---|---|
| A | 接收成功 | 已发送，有回执 | 不再发送 |
| B | 接收成功 | 已领走，尚无回执 | 查这次处理的结果，暂不重复提交 |
| C | 明确拒绝 | 无 | 空位可用时重试 |

这张表来自逐条投递。若只有原来那次 `addAll` 的异常，压根填不满第二列。队列里的元素也没有天然的业务编号。两封内容完全相同的通知，可能是同一封重发，也可能分别属于两笔交易。重试前需要约定用什么标识同一次发送。

## 一批只占一格的代价

再看输出里的 `free 1`。三条任务全进去了，还剩一格。把整张清单当作一个元素提交，解决了同批任务只交出去一半的问题，容量的单位也跟着变了。若每批最多一千条，两格最多能排两千条。再加上已经取走但还没处理完的批次，正在占用内存的任务会更多。

清单也得经得起等待。这里用 `List.of` 装不可变字符串。假定入队后生产者就清空可变列表，等它腾好地方，消费者才开始取。此时消费者手里就是空表。可以交出列表后放弃修改权，或在交付前复制。有可变字段的任务仍需单独处理，复制外层列表不会隔离任务内部的修改。

想想消费者正在处理这一批，A 的通知已经发出，B 出错，C 没轮到。整张清单只进过一次队列，整批重试依然可能让 A 收到两次通知。若进程还可能在发送后、记录成功前退出，单查本地记录也无法判断 A 的结果。可以给每次业务通知一个稳定编号，让接收方识别重发，或用这个编号查询对方的处理回执。

## 最后一个任务由谁取走

收工时的空队列同样容易误导人。生产者可能暂时没活，也可能真的停了。`BlockingQueue` 没有统一的关闭操作。对固定两名消费者的先进先出队列，可在所有生产者和重试入口都停下后，放入两个不会与工作混淆的结束标记。每人取到一个就退出。只放一个，另一人还可能堵在 `take()` 上。

如果为紧急任务换成 `PriorityBlockingQueue`，这个约定得重新检查。构造参数 2 只设置初始容量，队列没有两格的硬上限。假设紧急程度用数字排序，小数字先取。若普通任务的级别是 5，程序员随手给结束标记填了个 0，刚入队的标记就能越过排了半天的普通任务。两位消费者都能提前走掉。即便优先级相同，默认也不保证先到先走，需要明确次序。可以把标记排在所有实际工作之后，并等消费者都退出，再核对 A、B、C 各自的处理回执。

## Java 25 API

[BlockingQueue](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/BlockingQueue.html) · [ArrayBlockingQueue](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ArrayBlockingQueue.html) · [LinkedTransferQueue](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/LinkedTransferQueue.html) · [PriorityBlockingQueue](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/PriorityBlockingQueue.html)
