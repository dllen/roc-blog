---
title: "SynchronousQueue 的 size 总是零，任务真的没积压吗"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "线程池的工作队列是 SynchronousQueue，监控里的 size 长期为零，看起来似乎永远没有积压。但这个队列没有内部存储容量，零长度并不能证明所有任务都顺利完成。工作可能已经在执行，也可能有线程等待交接，或者提交者正在队列之外承担等待和执行成本。"
tldr: "SynchronousQueue 是无容量交接点，size 为零不代表没有等待、执行压力或拒绝。"
taxonomies:
  tags: ["Java", "SynchronousQueue"]
keywords: ["SynchronousQueue", "Java", "SynchronousQueue 的 size 总是零"]
---

线程池的工作队列是 SynchronousQueue，监控里的 size 长期为零，看起来似乎永远没有积压。但这个队列没有内部存储容量，零长度并不能证明所有任务都顺利完成。工作可能已经在执行，也可能有线程等待交接，或者提交者正在队列之外承担等待和执行成本。

## 交接点不是仓库

Java 文档说明，SynchronousQueue 没有内部容量，连一格都没有；一次放入要与对应的取出配对。它的集合视图会表现为空，size 返回零。[1]

因此生产者在 put 上等待，不等于元素已经进入一个可计数的缓冲队列。消费者在 take 上等待，也不会让 size 变成负数。公平策略影响等待线程交接顺序，不会把容量变成可缓存任务的空间。

## 在线程池里，提交不一定阻塞等待交接

ThreadPoolExecutor 使用这种队列时采用直接交接思路；没有线程可立即接收时，入队尝试可能失败，随后按池的规则尝试创建线程或走拒绝策略。[2] 不能把裸队列 put 的阻塞行为直接套到 execute 的全部行为上。

这会改变积压的位置：若允许增加工作线程，压力可能变成线程数量；若拒绝策略让调用者执行，压力可能回到请求处理线程；若拒绝或丢弃，队列长度仍然可以保持零。

## 用完成过程衡量压力

更有用的观测包括任务正在执行多久、完成速率、提交到开始的等待、线程数量以及拒绝次数。若直接使用阻塞交接，还应看有多少调用者等待，以及它们占用哪些线程。

size 为零只能回答这个队列集合视图的一个问题，不能代表整个任务系统没有排队。当工作从队列转移到线程、调用方或外部等待里，监控也必须跟着实际执行路径移动。

参考资料：

[1] [Java SE 21：SynchronousQueue](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/SynchronousQueue.html)
[2] [Java SE 21：ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)
