---
draft: false
title: "一个页面要超时默认值，怎么保住另一个页面的真实结果？"
date: "2026-12-15"
slug: "java-completablefuture-copy-timeout"
extra:
  update_date: "2026-12-15"
description: "两个页面共享同一份查询。预览可以立即展示默认值，详情必须等到真实值。把超时策略设在一份副本上，检查返回对象的身份。设置超时返回的还是被设置的那个对象。让预览先拿到默认值，原查询此时仍未完成。之后提交 8，详情拿到 8，预览保留原先的默认值。"
tldr: "若直接给共享对象设这个策略，默认值就有机会决定所有读者的结果。副本只隔开完成状态，并不会复制底层查询。"
taxonomies:
  tags: ["Java", "异步组合"]
keywords: ["CompletableFuture.completeOnTimeout", "异步组合", "timeout copy"]
---

两个页面共享同一份查询。预览可以立即展示默认值，详情必须等到真实值。把超时策略设在一份副本上，检查返回对象的身份。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var source = new CompletableFuture<Integer>();
    var copy = source.copy();
    var fast = copy.completeOnTimeout(-1, 0, TimeUnit.SECONDS);
    IO.println(fast == copy);
    IO.println(fast.join());
    IO.println(source.isDone());
    source.complete(8);
    IO.println(source.join());
    IO.println(fast.join());
}
```

运行结果

```text
true
-1
false
8
-1
```

设置超时返回的还是被设置的那个对象。让预览先拿到默认值，原查询此时仍未完成。之后提交 8，详情拿到 8，预览保留原先的默认值。

若直接给共享对象设这个策略，默认值就有机会决定所有读者的结果。副本只隔开完成状态，并不会复制底层查询。

---

参考 [Java SE 25 · CompletableFuture.completeOnTimeout](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CompletableFuture.html)。
