---
title: "共享查询的超时该设在哪个 CompletableFuture 上？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "预览和详情共享一次查询，只有预览可以提前显示占位值。把超时设在共享对象和副本上各跑一次，看迟到的真实结果还能否写入。再沿着同一条调用链，判断合并结果、恢复异常和记录日志会怎样影响交付。"
tldr: "completeOnTimeout 和 orTimeout 会改变接收调用的对象。只给预览设期限时，从共享结果复制一条分支，详情继续读取原查询。"
taxonomies:
  tags: ["Java", "并发编程", "CompletableFuture"]
keywords: ["completeOnTimeout","CompletableFuture.copy","orTimeout","anyOf","exceptionally"]
slug: "java-future-branches"
draft: false
---

共享查询的超时该设在哪个 `CompletableFuture` 上？商品列表里有个库存角标，查得慢就暂时画一条横线。点进详情页，用户想看到的是确切件数。两处用同一次库存查询可以省一次请求，但有个麻烦。角标等不及的时候，详情页可能也跟着拿到一条横线。

假设库存查询最后查到了 8 件，暂用 -1 代表横线。这两个数字有机会各自送到该去的地方吗？

## 只换掉方法左边的对象

`CompletableFuture` 允许生产者用 `complete(8)` 交出结果。若对象尚未完成，这次写入成功，返回 `true`。若之前已有结果，普通的 `complete` 就不能再改写，返回 `false`。这个布尔值能帮我们判断真实库存有没有送到详情页。

下面手动扮演查询服务。先等预览读到占位值，才让查询返回 8。超时设成零，目的是让两次实验的先后顺序一致，无需猜测一次网络请求要跑多久。把示例保存为 `Demo.java`，用 JDK 25 执行 `java Demo.java`。

```java
import java.util.concurrent.*;

void test(boolean separate) throws Exception {
    var stock = new CompletableFuture<Integer>();
    var target = separate ? stock.copy() : stock;
    var preview = target.completeOnTimeout(-1, 0, TimeUnit.SECONDS);
    int shown = preview.get(5, TimeUnit.SECONDS);
    IO.println("same target " + (preview == target) + " preview " + shown);
    IO.println("stock ready " + stock.isDone());
    IO.println("accepted " + stock.complete(8) + " detail " + stock.join());
}

void main() throws Exception {
    test(false);
    test(true);
}
```
```text
same target true preview -1
stock ready true
accepted false detail -1
same target true preview -1
stock ready false
accepted true detail 8
```

第一遍，`stock`、`target`、`preview` 三个名字指向同一个对象。`completeOnTimeout` 到期时把 -1 填了进去，填写方式和交付一个正常结果一样。等查询服务返回，`stock` 的位置已经被占了。如果详情页只检查有没有异常，它还会把这个 -1 当成查库存成功。

第二遍只改了一处。`stock.copy()` 生成另一个对象，上游正常完成时，副本也可以跟着拿到那个值。这里副本抢先填入了 -1，原来的 `stock` 仍然空着，后来顺利接收了 8。如果先拿到 8，等副本也完成了再到期限，预览就会显示 8。

`copy()` 不会再发一次请求。它也不深拷贝查询返回的内容。换成一张可以修改的库存明细表，两个页面拿到的仍可能是同一个表对象。分开了完成状态，还得另外考虑谁能改表里的行。

## 想提前报错，也得选对对象

假如预览超时后要显示重试按钮，可以在预览副本上用 `orTimeout`，让它到期后以 `TimeoutException` 异常完成。把它放在 `stock` 上，详情页照样会受影响。这两种超时方法都会返回被设置的对象，换个变量接返回值，原有的关系并不会变。

还有一种容易设错对象的写法。假设先拿到商品编号，再调用异步的 `lookup` 查库存。用 `id.thenApply(this::lookup)` 接起来，外层一拿到查询句柄就算完成，哪怕查询本身还没返回。给外层设期限，可能根本管不到取库存花的时间。用 `id.thenCompose(this::lookup)` 则会等里面的查询结束。想给预览限定整段等待时间，可以在这条组合结果的副本上设期限。

若仅仅是当前调用者不愿继续阻塞，限时 `get` 就够了。程序中给 `get` 的五秒是测试最多等多久。它要是抛了超时异常，这次读取就结束了，`get` 本身不会给 `stock` 写入任何值。至于底层请求还要不要继续跑，得看有没有别的读者和查询服务提供的取消手段。详情页还在等时，预览页不宜顺手把共享查询取消。

取消也会沿依赖关系传下去。直接取消 `stock`，依赖它的普通加一计算就可能以包着取消原因的异常结束，而它自己的 `isCancelled()` 仍然为假。统计用户撤回了几次请求，最好在用户做出动作的地方记一次，免得沿分支猜测来源。

如果写的是查询接口，对外返回 `CompletionStage` 类型也要留意实际对象。直接把普通 `stock` 交出去，调用者通过 `toCompletableFuture()` 还能拿回它本身。给只需要接后续操作的读者返回 `stock.minimalCompletionStage()`，读者再转成可写对象，写入也影响不到原查询。

## 把两个页面重新接起来会怎样

现在要给首页选一个库存值。有人提议让预览和详情比一场，谁先准备好就用谁。沿用第二遍程序，改成在设置超时之前，先把预览副本和 `stock` 交给 `anyOf`。随后仍让超时先发生，首页会拿到 -1。改用超时异常，首页就可能先拿到失败。`anyOf` 接受率先完成的结局，连占位值和错误也算。

如果要求至少一份可信库存，应该让真实查询参与比较，把横线留给显示层。多个查询都可能失败时，还要记得在全部失败后给等待者一个明确答复。过滤之后没有候选，`anyOf()` 会留下一个未完成对象，等不到赢家。

`allOf` 适合等所有分支收尾。哪怕预览已经超时报错，只要详情还没结束，组合就仍在等。等齐之后，任一分支失败都会让组合异常完成。全部成功时组合只交出 `null`，具体件数仍要向各个分支取。没有输入时，它直接正常完成。

## 错误在哪一步变成了横线

再假设查询返回的是文本。上游按时交出 `"eight"`，解析整数会失败。如果把 `exceptionally` 接在解析之后，让它碰到任何异常都返回 -1，接口格式错误也会被画成横线。把恢复放到解析之前，解析失败就能传到下游。若只有超时允许降级，恢复函数内部还要核对异常原因，把其他失败继续传出去。

同样要看清交付给页面的是哪一段。如果原查询成功，接在 `whenComplete` 里的日志代码却抛了异常，那么原查询仍然成功，日志操作返回的新阶段会失败。再给这个新阶段接一个通用的兜底，页面就可能因为日志写不进去而丢掉库存数字。

遇到“明明查到了 8，为什么还显示横线”，可以沿着页面实际读取的对象往回找。`stock.complete(8)` 返回假，查谁提前结束了共享对象。它返回真，原查询里也能读到 8，就转去查预览副本、解析和日志后面的恢复函数。

## 参考资料

- [Java SE 25 · CompletableFuture](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CompletableFuture.html)
- [Java SE 25 · CompletionStage](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/CompletionStage.html)
- [Java SE 25 · Future](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.html)
