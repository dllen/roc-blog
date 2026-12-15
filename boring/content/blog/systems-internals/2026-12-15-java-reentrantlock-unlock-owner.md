---
draft: false
title: "超时处理线程能替工作线程释放锁吗？"
date: "2026-12-15"
slug: "java-reentrantlock-unlock-owner"
extra:
  update_date: "2026-12-15"
description: "看门线程发现任务超时，想替它做一次清理。让持有者主动等候，确保清理动作发生时锁还在手中。清理者调用 unlock 被拒绝。等它退出后，原线程依然持有锁。超时改变的是调用方的等待意愿，锁并没有随之转手。"
tldr: "把释放放在持有者的退出路径。跨线程交接若只需要发出完成信号，可以用闩锁，不能让超时回调假定写入已经结束。"
taxonomies:
  tags: ["Java", "锁与读写协调"]
keywords: ["ReentrantLock.unlock", "锁与读写协调", "foreign unlock"]
---

看门线程发现任务超时，想替它做一次清理。让持有者主动等候，确保清理动作发生时锁还在手中。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var l = new ReentrantLock();
    l.lock();
    try {
        Thread.startVirtualThread(() -> {
            try { l.unlock(); } catch (IllegalMonitorStateException e) { IO.println("denied"); }
        }).join();
        IO.println(l.isHeldByCurrentThread());
    } finally { l.unlock(); }
}
```

运行结果

```text
denied
true
```

清理者调用 unlock 被拒绝。等它退出后，原线程依然持有锁。超时改变的是调用方的等待意愿，锁并没有随之转手。

把释放放在持有者的退出路径。跨线程交接若只需要发出完成信号，可以用闩锁，不能让超时回调假定写入已经结束。

---

参考 [Java SE 25 · ReentrantLock.unlock](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html)。
