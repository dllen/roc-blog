---
title: "一批 Future，怎样先交付快的结果，又保留输入次序？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "一批图片里，封面最慢，第二张损坏，第三张已经能预览。用完成队列及时交付已结束的任务，同时把成功和失败放回原来的位置。再比较只要最终清单、只要一个有效答案时，等待和取值方式该怎样改。"
tldr: "完成队列决定下一份取谁，提交时登记的输入位置决定写到哪里。即使任务抛错，没有返回值，也能还原它在清单里的位置。"
taxonomies:
  tags: ["Java", "并发编程", "Future"]
keywords: ["ExecutorCompletionService","invokeAll","invokeAny","Future.state"]
slug: "java-future-collection"
draft: false
---

一批 Future，按提交顺序挨个调用 `get()`，写导出清单很方便。预览页面照搬这个循环，就可能出现一整排空白。最左边的封面还在生成，后面两张早有了结果，页面却连哪张图损坏了都说不出来。

假设相册只收了三张图。A 是封面，耗时最长。B 的文件头有问题，解码直接抛错。C 是一张小图。用户希望先看到 B 的错误和 C 的缩略图，导出记录又必须依次列出 A、B、C。能同时满足这两件事吗？

## 位置该记在哪里

最直观的办法是让每个任务返回一对值，里面有原来的编号和缩略图。C 返回数字 3 和图片，界面就把它放到第三格。轮到 B，麻烦来了。它抛出了异常，连用来装编号的那对值都没能返回。负责接收结果的人凭什么知道第二格该标红？

换个时机登记。`ExecutorCompletionService` 把任务交给指定的线程池去执行，调用 `submit` 时就会给你一个 `Future`。这里用一张表把它和输入位置绑定。任务结束后，这个服务会把相应的 `Future` 放进完成队列。取到它就能找到原来的位置，至于读取缩略图时会不会出错，已经不影响定位了。

## 让第二格最先报错

下面用字符串代替图片。池子有两条工作线程，A 要等到放行，另一条线程可以依次处理 B 和 C。即使 B 和 C 都在主线程开始收结果之前结束，完成队列也会保留它们。把代码保存为 `Demo.java`，用 JDK 25 执行 `java Demo.java`。

```java
import java.util.concurrent.*;

void main() throws Exception {
    var gate = new CountDownLatch(1);
    var rows = new String[3];
    var slots = new IdentityHashMap<Future<String>, Integer>();
    try (var pool = Executors.newFixedThreadPool(2)) {
        var ready = new ExecutorCompletionService<String>(pool);
        try {
            var a = ready.submit(() -> { gate.await(); return "A"; });
            slots.put(a, 0);
            slots.put(ready.submit(() -> { throw new IOException("bad"); }), 1);
            slots.put(ready.submit(() -> "C"), 2);
            try {
                a.get(0, TimeUnit.SECONDS);
            } catch (TimeoutException expected) {
                IO.println("A " + a.state());
            }
            for (int i = 0; i < rows.length; i++) {
                var item = ready.take();
                int k = slots.remove(item);
                rows[k] = switch (item.state()) {
                    case SUCCESS -> "ok " + item.resultNow();
                    case FAILED -> "error " + item.exceptionNow().getMessage();
                    case CANCELLED -> "cancelled";
                    case RUNNING -> throw new AssertionError();
                };
                IO.println((k + 1) + " " + rows[k]);
                if (i == 1) gate.countDown();
            }
        } finally {
            gate.countDown();
        }
    }
    IO.println(Arrays.toString(rows));
}
```
```text
A RUNNING
2 error bad
3 ok C
1 ok A
[ok A, error bad, ok C]
```

主线程每次报出格号时，页面就可以更新对应的格子。`rows` 始终按输入位置写，循环结束就得到了导出顺序。表用 `IdentityHashMap`，凭拿回来的同一个对象认领位置。这里只有主线程读写表和数组，工作线程专心处理图片。如果另开线程一边提交一边收结果，还要防止收取方在登记之前就拿到一个很快结束的任务。即使把表换成支持并发读写的实现，这个时间差也依然存在。一个简单办法是让同一个接收线程既登记又取结果，若要拆开，收取方就要等登记完成的信号。

程序里留了两道限制，让输出可以复现。A 等到主线程领完两份结果才获准结束。剩下的一条线程得做完 B 才能接 C。如果改成三条工作线程，B 和 C 就可能交换顺序。此时仍能验证最后一行，以及第一格在另外两格之后更新。

有一个改动会让程序挂住。把线程池缩到一条线程，A 会独占它等放行，B 和 C 只能排队。主线程又约好等 B 和 C 结束才放行，谁也走不下去。这里的闩锁是为了演示顺序，实际生成封面不该依赖页面已经收到了几张图。

## 等待结束时，任务可能还没结束

首行的 `RUNNING` 只说明 A 尚未完成。即使它还没获得执行机会，也能报出这个状态。`get(0, ...)` 给这一次读取的等待时间是零，超时就返回到异常处理处。A 后来顺利出现在完成队列里，中间没有重新提交。

反过来，`take()` 取到的任务已经有了结局，却未必有可用的图片。`resultNow()` 留给成功项，失败原因从 `exceptionNow()` 取，取消的情况单独展示。假如允许图片正常返回 `null` 表示没有预览，仍要保留“成功但无预览”这个位置。单独测试返回值是否为空，容易把它和还没写入的空格混在一起。

把成功值换成一句话也要小心。如果改用 `submit(task, "已验证")` 交一份 `Runnable`，只要任务正常返回，读取时就能拿到这句预填的文案。它无法证明任务内部真的核对过图片内容。

这段代码会领三次结果，因为三次提交都成功，完成队列也使用默认配置。如果改用容量很小的自定义完成队列，满队列可能使已完成的结果无法被领取，第三次 `take()` 就有可能一直等。要限制在途数量，可以少提交几份，领到一份才补交一份。

实际页面若只肯等一秒，可以给整批定一个截止时间，每次调用 `poll` 只给剩余的等待时间。用完后把登记表里还没领到的格子标成“暂未收到”，即使此刻刚好有一份已经完成也说得通。示例里离开 `try` 时还要关闭线程池并等待它终止。若要让页面按时返回，剩余任务的收尾应由更长寿的执行器和后台接收方负责。取消一个已经开始的任务，也不能保证它立刻停止写入缓存。

## 如果去掉预览页

只生成最终清单，可以用不带超时的 `invokeAll`。正常返回时，各项都已结束，列表按输入集合的迭代顺序排列。拿到第二项要单独处理它的失败，别让一次 `get` 抛出的异常打断整个循环，漏掉第三项已经成功的图片。

需求再变一次，三台服务器存着同一张图，拿到任意一个完整副本就够了。`invokeAny` 允许前面的候选失败，有任务正常返回就有机会给出答案，返回时会取消尚未完成的候选。若服务器用一张空白占位图响应下载请求，正常返回也可能交出坏答案。把尺寸、内容或校验和的检查放到候选任务内部，验过再返回，才能把“正常结束”和“可以用作封面”对齐。

## 参考资料

- [Java SE 25 · ExecutorCompletionService](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ExecutorCompletionService.html)
- [Java SE 25 · Future](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.html)
- [Java SE 25 · Future.State](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.State.html)
- [Java SE 25 · ExecutorService](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ExecutorService.html)
