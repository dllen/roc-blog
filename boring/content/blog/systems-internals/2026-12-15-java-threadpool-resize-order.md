---
draft: false
title: "线程池从两条扩到四条，为什么改配置的顺序会导致失败？"
date: "2026-12-15"
slug: "java-threadpool-resize-order"
extra:
  update_date: "2026-12-15"
description: "目标是把核心数和上限同时从 2 调到 4。两个目标数本身合法，可配置接口一次只改一个字段，中间状态也要通过检查。核心数先升到 4 会撞上旧上限 2。把上限放宽后同样的更新就能成功。缩容时方向相反，核心数还在 4 就不能把上限降到 2。"
tldr: "应用配置前验证成对的目标，变更期间串行化写入。两个方法分开执行，中途失败要重新读取实际状态，不能假定整批回滚。"
taxonomies:
  tags: ["Java", "线程池"]
keywords: ["ThreadPoolExecutor.setCorePoolSize", "线程池", "resize order"]
---

目标是把核心数和上限同时从 2 调到 4。两个目标数本身合法，可配置接口一次只改一个字段，中间状态也要通过检查。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    try (var p = new ThreadPoolExecutor(2, 2, 0, TimeUnit.SECONDS, new LinkedBlockingQueue<>())) {
        try { p.setCorePoolSize(4); } catch (IllegalArgumentException e) { IO.println(p.getCorePoolSize()); }
        p.setMaximumPoolSize(4);
        p.setCorePoolSize(4);
        IO.println(p.getCorePoolSize());
    }
}
```

运行结果

```text
2
4
```

核心数先升到 4 会撞上旧上限 2。把上限放宽后同样的更新就能成功。缩容时方向相反，核心数还在 4 就不能把上限降到 2。

应用配置前验证成对的目标，变更期间串行化写入。两个方法分开执行，中途失败要重新读取实际状态，不能假定整批回滚。

---

参考 [Java SE 25 · ThreadPoolExecutor.setCorePoolSize](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)。
