---
draft: false
title: "锁明明空着，为什么申请时还会抛中断异常？"
date: "2026-12-15"
slug: "java-lock-interruptibly-before-acquire"
extra:
  update_date: "2026-12-15"
description: "任务在进入临界区之前收到了取消信号。此时没有竞争者，调用可中断的加锁方法，观察代码能否越过入口。方法在入口检查中断，走到异常分支并清除标志。最后一次尝试能成功，说明这个失败路径和锁被别人长期占用无关。"
tldr: "示例第二次获取只用来做对照。业务决定接受取消时应结束任务，交给上层处理时则传递异常或恢复中断状态。"
taxonomies:
  tags: ["Java", "锁与读写协调"]
keywords: ["ReentrantLock.lockInterruptibly", "锁与读写协调", "interrupt lock"]
---

任务在进入临界区之前收到了取消信号。此时没有竞争者，调用可中断的加锁方法，观察代码能否越过入口。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var l = new ReentrantLock();
    Thread.currentThread().interrupt();
    try { l.lockInterruptibly(); l.unlock(); } catch (InterruptedException e) { IO.println("cancel"); }
    IO.println(Thread.currentThread().isInterrupted());
    boolean ok = l.tryLock();
    try { IO.println(ok); } finally { if (ok) l.unlock(); }
}
```

运行结果

```text
cancel
false
true
```

方法在入口检查中断，走到异常分支并清除标志。最后一次尝试能成功，说明这个失败路径和锁被别人长期占用无关。

示例第二次获取只用来做对照。业务决定接受取消时应结束任务，交给上层处理时则传递异常或恢复中断状态。

---

参考 [Java SE 25 · ReentrantLock.lockInterruptibly](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html)。
