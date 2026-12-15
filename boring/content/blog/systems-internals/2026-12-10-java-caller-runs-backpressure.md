---
title: "CallerRunsPolicy 配上了，为什么关闭后任务却悄悄消失"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "CallerRunsPolicy 常被理解成“线程池忙了，提交者自己做，任务就不会丢”。可它还有一个明确条件：线程池已经关闭时，任务会被丢弃。若调用方把 submit 返回的 Future 当成已经接收任务的保证，就可能遇到没有执行、没有完成，却一直等不到结果的情况。"
tldr: "CallerRunsPolicy 在执行器关闭时丢弃任务；被丢弃且未取消的 FutureTask 可能一直不完成。"
taxonomies:
  tags: ["Java", "线程池"]
keywords: ["线程池", "Java", "CallerRunsPolicy 配上了"]
---

CallerRunsPolicy 常被理解成“线程池忙了，提交者自己做，任务就不会丢”。可它还有一个明确条件：线程池已经关闭时，任务会被丢弃。若调用方把 submit 返回的 Future 当成已经接收任务的保证，就可能遇到没有执行、没有完成，却一直等不到结果的情况。

## 正常饱和与关闭走向不同

Java 的策略文档规定，CallerRunsPolicy 通常在调用 execute 的线程里运行任务；如果执行器已经关闭，则丢弃任务。[1] 因而这个策略的反馈减速效果，不能被解释成任何状态下都保证执行。

设线程池已经 shutdown，随后仍有调用者提交任务。拒绝处理器被调用，却不抛出拒绝异常，也不运行任务。单看调用有没有正常返回，调用者可能不知道任务已走了丢弃路径。

## Future 需要有人把状态推进到结束

submit 通常把任务包装为可记录结果的 FutureTask，再交给 execute。如果包装对象被拒绝策略直接丢掉，它既没有运行，也没有被取消，Future 就可能维持未完成状态。这里是根据包装与丢弃控制流推导的结果，不是所有执行器和策略的统一行为。

无期限调用 get，会让这种遗漏变成请求悬挂。给 get 加超时能约束调用者等待，却不能让被丢弃的任务恢复执行；错误仍应在任务接收协议中处理。

## 把“已经接收”定义清楚

对于必须反馈执行结果的任务，可以使用明确抛出拒绝异常的策略，或设计能够将相应结果对象置为失败/取消的拒绝处理。自定义策略要与任务包装方式一致，不能假设收到的每个 Runnable 都能随意转换成同一具体类型。

关闭时还需协调生产者停止提交与执行器停止接收的顺序。即使业务先检查 isShutdown，检查之后也可能发生关闭，最终仍应以执行器实际接收结果为准。

CallerRunsPolicy 是一种有条件的过载反馈机制。若任务不能静默丢弃，就要把关闭状态的分支一起纳入接口与测试，而不能只压测“线程全忙”的情况。

参考资料：

[1] [Java SE 21：CallerRunsPolicy](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.CallerRunsPolicy.html)
[2] [Java SE 21：ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)
