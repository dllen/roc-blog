---
draft: false
title: "一个虚拟线程明明活着，为什么线程组查不到它？"
date: "2026-12-15"
slug: "java-thread-enumerate-virtual-threads"
extra:
  update_date: "2026-12-15"
description: "监控想用当前线程组的枚举结果统计活跃任务。让一个虚拟线程停在明确的等待点，然后同时查存活标志和枚举名单。闩锁保持关闭，目标无法自行结束。枚举只收录相应范围内的平台线程，虚拟线程不在其中。数组还可能截断，所以单靠一次没找到也证明不了别的线程已退出。"
tldr: "若要统计未完成的任务，就在接单和收尾处记账，单独处理拒绝与取消。线程组的估计数量回答不了这个业务问题。"
taxonomies:
  tags: ["Java", "线程生命周期"]
keywords: ["Thread.enumerate", "线程生命周期", "count virtual"]
---

监控想用当前线程组的枚举结果统计活跃任务。让一个虚拟线程停在明确的等待点，然后同时查存活标志和枚举名单。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var gate = new CountDownLatch(1);
    var t = Thread.startVirtualThread(() -> { try { gate.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } });
    try {
        var threads = new Thread[64];
        Thread.enumerate(threads);
        IO.println(t.isAlive());
        IO.println(Arrays.asList(threads).contains(t));
    } finally { gate.countDown(); t.join(); }
}
```

运行结果

```text
true
false
```

闩锁保持关闭，目标无法自行结束。枚举只收录相应范围内的平台线程，虚拟线程不在其中。数组还可能截断，所以单靠一次没找到也证明不了别的线程已退出。

若要统计未完成的任务，就在接单和收尾处记账，单独处理拒绝与取消。线程组的估计数量回答不了这个业务问题。

---

参考 [Java SE 25 · Thread.enumerate](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)。
