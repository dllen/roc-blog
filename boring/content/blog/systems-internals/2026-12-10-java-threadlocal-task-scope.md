---
title: "ThreadLocal 没有跨线程，为什么还是读到了上个请求的数据"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "ThreadLocal 的值没有被其他线程直接访问，也可能在请求之间串用，因为线程池会让同一个线程处理多个任务。本文用两个连续任务说明线程隔离与请求隔离的差别，解释异常路径中的 remove、嵌套上下文恢复，以及为何垃圾回收不能替代任务边界清理。"
tldr: "ThreadLocal 隔离的是线程，不是任务。在线程池边界设置上下文时，要在结束路径清理；支持嵌套调用时，还需保存并恢复外层状态。"
taxonomies:
  tags: ["Java", "ThreadLocal", "并发"]
keywords: ["threadlocal-task-scope", "Java", "ThreadLocal", "并发"]
---

一个线程池只有一个工作线程。任务 A 往 ThreadLocal 写入 `request-A`，然后结束。任务 B 随后在同一线程执行，第一次 get 就读到了 `request-A`。

没有发生跨线程读取。恰恰因为线程被复用，上一份值一直留在同一个线程里。

## 隔离单位是线程，生命周期可能长于请求

ThreadLocal 的 get、set、remove 都操作当前线程对应的那份值。官方文档还说明，只要线程仍然存活且 ThreadLocal 实例可达，线程就持有这份值的隐式引用。[1]

一个应用级静态 ThreadLocal 可能一直可达，池线程也可能存活很久。如果任务结束时没有清理，值的生命周期就由这两个长寿对象决定，而不是由那一次请求决定。

因此，“线程安全”并不直接推出“上下文正确”。值没有被并发写坏，也可能属于已经结束的另一个任务。

## 在拥有任务边界的地方清理

如果某个入口保证进入时没有外层同名上下文，并由它完整拥有本次设置，可以使用这样的结构：

```java
try {
    currentContext.set(context);
    handleRequest();
} finally {
    currentContext.remove();
}
```

`currentContext`、`context` 与 `handleRequest` 是作用域示例。finally 的价值在于把异常返回也纳入清理路径，而不只清理正常成功的请求。

只在下一次任务开始时覆盖值，仍有漏洞：新任务可能在设置前就读取，也可能走了无需设置的分支。边界结束时清理，可以避免把上一次的状态交给这些分支。

`remove()` 与 `set(null)` 的语义也不完全一样。官方文档规定，remove 后再 get，会重新调用 initialValue；而 set(null) 已经设置了一份值，不等价于从未初始化。[1]

## 嵌套场景，不能一律 remove

假设请求入口已经设置了外层上下文，中间库临时切换为另一个上下文。库退出时如果直接 remove，会把外层状态也一并拿走。

这种可重入作用域应保存进入前状态，退出时恢复。若业务需要区分“没有值”与“显式设置为 null”，还要额外记录这种状态，不能仅靠一次 get 返回 null 猜测。

这与顶层任务边界并不矛盾：顶层负责确保本次任务不把状态泄给下次任务，内层负责让临时变化不破坏外层。清理策略应与拥有的作用域匹配。

## GC 不知道一个请求已经结束

有些讨论把问题归结为 ThreadLocalMap 的弱引用，容易让人以为等待 GC 就能解决串值。对于一个仍然被应用访问的 ThreadLocal，任务 B 在同线程 get 到任务 A 的值，本来就是现有 API 语义，不需要任何垃圾回收异常。

即使讨论不再可达键的内部清理，也不能把某个清理机会当成请求结束协议。GC 无法替应用判断“这个值现在已经不属于下一个请求”。

异步执行还有另一类问题：任务切到另一个线程后，普通 ThreadLocal 不会自动携带所需上下文。在线程 A 上清理，也不意味着线程 B 的状态已经被处理。传递与清理应在实际执行边界成对设计。

一个有针对性的复现只需要单线程执行器、两个顺序提交的任务和同一个 ThreadLocal。先让第一任务设置值，再观察第二任务；随后把第一任务改为 finally remove，检查第二任务恢复到初始值。它能把线程复用的语义展示出来，无需等待并发竞争或内存泄漏。

## 来源

[1] Oracle Java 21：[ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html)，类说明、get、set、remove、initialValue。
