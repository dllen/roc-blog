---
title: "抓住 InterruptedException 之后，为什么线程又不肯停了"
date: "2026-12-10"
description: "线程被 interrupt 之后，在 sleep 或 wait 里抛出 InterruptedException，看上去已经收到了停止通知。可 catch 只打印日志再继续循环，线程又会继续执行。原因不仅是没有 return：这些阻塞方法抛出异常时还会清除中断状态，后续代码可能连这个通知也观察不到。"
tldr: "相应阻塞调用抛出 InterruptedException 时会清除中断标志；传播通知与结束当前任务都需要明确控制流。"
taxonomies: {"tags": ["Java", "线程中断"]}
keywords: ["线程中断", "Java", "抓住 InterruptedException 之后"]
draft: false
slug: "java-interrupted-exception-cancellation"
extra:
  update_date: "2026-12-10"
aliases:
  - "/blog/java-interrupted-exception-cancellation/"
---

线程被 interrupt 之后，在 sleep 或 wait 里抛出 InterruptedException，看上去已经收到了停止通知。可 catch 只打印日志再继续循环，线程又会继续执行。原因不仅是没有 return：这些阻塞方法抛出异常时还会清除中断状态，后续代码可能连这个通知也观察不到。

## 异常和标志属于同一次通知的不同路径

Java Thread 文档说明，线程在 wait、join、sleep 等相应阻塞方法中被中断，会收到 InterruptedException，同时清除中断状态；其他情形有各自规则，不能把所有阻塞调用归为一类。[1]

因此 catch 后继续调用 isInterrupted，不一定仍看到 true。中断是一种协作机制，需要目标代码及其调用栈参与处理；它不保证在任意位置立即终止线程。

## 能传播时传播，不能传播时明确退出

若方法可以声明 InterruptedException，通常让调用者决定如何收尾更清楚。若接口不能抛出，可以在 catch 中恢复当前线程的中断状态，并结束当前任务：

```java
catch (InterruptedException e) {
    Thread.currentThread().interrupt();
    return;
}
```

这是一个需要置于相应方法控制流中的片段。恢复标志是把通知留给上层，return 是本层决定停止，两者作用不同。

## 恢复标志以后继续等，也可能出问题

如果在一个反复调用可中断等待的 while 内，catch 恢复标志后马上进入下一次等待，下一轮可能立即再次抛出异常，形成持续报错的忙循环。机械添加 interrupt 并不能替代退出或重新制定等待策略。

计算型循环还需要安排可检查的停止点；某些 I/O 对中断的响应则应查相应 API，不能从 sleep 的行为外推。检查实现时，把任务完成、取消、异常收尾分别沿控制流走一遍，比单看 catch 里有没有恢复标志更可靠。

参考资料：

[1] [Java SE 21：Thread](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Thread.html)
