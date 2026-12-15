---
draft: false
title: "手里拿着原任务，怎么从线程池队列里删不掉它？"
date: "2026-12-15"
slug: "java-threadpool-remove-submitted-task"
extra:
  update_date: "2026-12-15"
description: "同一份 Runnable 用 submit 送进线程池。工作线程暂时占满，排队任务不可能被取走。分别试着删除原对象和提交返回的包装对象。队列里保存的是包装后的任务。原对象匹配不到，换成包装对象才能移走。成功移除以后，结果句柄仍然没有收到终止信号。"
tldr: "示例特意使用默认实现才能做这个强制转换。面向通用执行器时保存 Future 并调用取消接口，队列回收单独处理。"
taxonomies:
  tags: ["Java", "线程池"]
keywords: ["ThreadPoolExecutor.remove", "线程池", "remove wrapped"]
---

同一份 Runnable 用 submit 送进线程池。工作线程暂时占满，排队任务不可能被取走。分别试着删除原对象和提交返回的包装对象。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var gate = new CountDownLatch(1);
    try (var p = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new LinkedBlockingQueue<>())) {
        try {
            p.submit(() -> { gate.await(); return 1; });
            Runnable job = () -> {};
            var f = p.submit(job);
            IO.println(p.remove(job));
            IO.println(p.remove((Runnable) f));
            IO.println(f.isDone());
            f.cancel(false);
        } finally { gate.countDown(); }
    }
}
```

运行结果

```text
false
true
false
```

队列里保存的是包装后的任务。原对象匹配不到，换成包装对象才能移走。成功移除以后，结果句柄仍然没有收到终止信号。

示例特意使用默认实现才能做这个强制转换。面向通用执行器时保存 Future 并调用取消接口，队列回收单独处理。

---

参考 [Java SE 25 · ThreadPoolExecutor.remove](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)。
