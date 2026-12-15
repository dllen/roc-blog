---
draft: false
title: "方法名带 Async，就一定会换线程吗？"
date: "2026-12-15"
slug: "java-thenapplyasync-direct-executor"
extra:
  update_date: "2026-12-15"
description: "给后续计算传一个收到任务便直接执行的执行器。原始结果已经准备好，注册回调时记录执行者是否就是调用线程。传入的执行器调用任务本身的 run，没有另外安排工作线程。回调在原线程完成，返回句柄也已经就绪。这个反例只需要一个合法的执行器。"
tldr: "要求耗时工作离开界面线程时，要检查实际执行器和饱和时的处理方式。只看异步方法名，判断不了任务最后在哪里执行。"
taxonomies:
  tags: ["Java", "异步组合"]
keywords: ["CompletableFuture.thenApplyAsync", "异步组合", "inline async"]
---

给后续计算传一个收到任务便直接执行的执行器。原始结果已经准备好，注册回调时记录执行者是否就是调用线程。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var caller = Thread.currentThread();
    Executor direct = Runnable::run;
    var src = CompletableFuture.completedFuture(1);
    var next = src.thenApplyAsync(x -> Thread.currentThread() == caller, direct);
    IO.println(next.isDone());
    IO.println(next.join());
}
```

运行结果

```text
true
true
```

传入的执行器调用任务本身的 run，没有另外安排工作线程。回调在原线程完成，返回句柄也已经就绪。这个反例只需要一个合法的执行器。

要求耗时工作离开界面线程时，要检查实际执行器和饱和时的处理方式。只看异步方法名，判断不了任务最后在哪里执行。

---

参考 [Java SE 25 · CompletableFuture.thenApplyAsync](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CompletableFuture.html)。
