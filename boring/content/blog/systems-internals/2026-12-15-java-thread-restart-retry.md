---
draft: false
title: "失败重试时，能把原来的 Thread 再启动一次吗？"
date: "2026-12-15"
slug: "java-thread-restart-retry"
extra:
  update_date: "2026-12-15"
description: "第一次导出已经收尾，线程也不再存活。重试器看到 isAlive 为假便复用这个对象，结果第二次导出根本没进任务体。第一次 join 排除了两次运行重叠的可能。终止和从未启动都能得到 false，但再次启动已终止的对象会抛异常。最后复用同一份任务，新线程顺利执行。"
tldr: "把重试策略放在创建线程的工厂外。示例里的计数器允许重复执行，换成写文件还要单独处理上次留下的半份结果。"
taxonomies:
  tags: ["Java", "线程生命周期"]
keywords: ["Thread.start", "线程生命周期", "retry thread"]
---

第一次导出已经收尾，线程也不再存活。重试器看到 isAlive 为假便复用这个对象，结果第二次导出根本没进任务体。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var n = new AtomicInteger();
    Runnable job = n::incrementAndGet;
    var t = new Thread(job);
    t.start();
    t.join();
    IO.println(t.isAlive());
    try { t.start(); } catch (IllegalThreadStateException e) { IO.println(t.getState()); }
    Thread.ofPlatform().start(job).join();
    IO.println(n.get());
}
```

运行结果

```text
false
TERMINATED
2
```

第一次 join 排除了两次运行重叠的可能。终止和从未启动都能得到 false，但再次启动已终止的对象会抛异常。最后复用同一份任务，新线程顺利执行。

把重试策略放在创建线程的工厂外。示例里的计数器允许重复执行，换成写文件还要单独处理上次留下的半份结果。

---

参考 [Java SE 25 · Thread.start](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)。
