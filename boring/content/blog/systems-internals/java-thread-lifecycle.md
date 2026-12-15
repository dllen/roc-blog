---
title: "线程已经结束，报表的零行可信吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "零行报表可能说明查询结果为空，也可能是任务根本没启动，或处理第一行前就出了错。用同一段 Java 代码观察线程状态、普通数组和异常处理器，判断等到线程结束后，调用方还需要什么证据才能交付。"
tldr: "已成功启动的线程经无参 join 正常等到终止后，等待者能看到线程写入的值。交付报表还需要任务明确报告成功。"
taxonomies:
  tags: ["Java", "并发编程", "线程生命周期"]
keywords: ["Thread.join","未捕获异常","线程重试","Java 内存模型"]
slug: "java-thread-lifecycle"
draft: false
---

线程已经结束，报表的零行可信吗？假设导出程序把行数存在一个初值为零的整数里。后台扫描订单，主线程调用 `join()`，回来后读这个数。今天恰好没有订单，输出零行很合理。要是连数据源都没打开呢？

给行数加一个“已完成”的标记似乎就够了。麻烦在于这行赋值放在哪里。放在 `join()` 后面，等于调用方替工作线程宣布成功。放进工作线程的 `finally`，连扫描中途抛异常也会走到这里。要选对地方，得看这两条执行路径究竟在哪一步分开。

## 让三个零出现在同一张表里

下面用一个只有一个元素的数组传行数。调用者和后台代码都能访问它。为了让每个观察点都可复现，第一次等待时故意还没启动线程。随后把同一个线程启动，模拟数据源打开失败。最后换一条线程，跑一次确实没有订单的查询。

在 JDK 25 下将程序保存为 `Demo.java`，运行 `java Demo.java`。每行依次打印线程状态、行数、任务是否走到成功分支、未捕获的异常类型。

```java
void export(boolean fail) throws InterruptedException {
    int[] rows = {0};
    boolean[] done = {false};
    String[] error = {"-"};
    var worker = Thread.ofPlatform().unstarted(() -> {
        if (fail) throw new IllegalStateException();
        rows[0] = 0;
        done[0] = true;
    });
    worker.setUncaughtExceptionHandler((t, ex) ->
        error[0] = ex.getClass().getSimpleName());
    Runnable show = () -> IO.println(worker.getState() + " " +
        rows[0] + " " + done[0] + " " + error[0]);
    if (fail) {
        worker.join();
        show.run();
    }
    worker.start();
    worker.join();
    show.run();
}

void main() throws InterruptedException {
    export(true);
    export(false);
}
```
```text
NEW 0 false -
TERMINATED 0 false IllegalStateException
TERMINATED 0 true -
```

第一行甚至没有写入者。无参 `join()` 对还没启动的线程立即返回。把调用藏进一个名叫“等报表”的公共方法也没用。那个方法拿到的可能只是一个准备好的线程对象，谁会在什么时候调用 `start()`，它无从得知。

第二行最值得留下来做测试。主线程照常从等待处继续，能打印出后台抛出的异常名。错误送到了工作线程的未捕获异常处理器，处理器写完数组，工作线程才终止。给 `join()` 外面加一个捕获 `IllegalStateException` 的分支，这次错误也进不去。

第三行的查询用写入常数零模拟，和初值相同。唯有执行到下一句，工作线程才亲自把成功标记设为真。换成实际导出，可以把这句放到文件成功关闭之后。关文件本身也可能失败。如果交付还要求远端确认收到完整内容，就得等那份确认。

## 为什么普通数组够用

第二行的异常名和第三行的成功标记，都由工作线程写入。这两处读取都在写入者退出以后。Java 内存模型规定，一条线程里的全部动作，都先行发生于另一条线程通过成功等待得知它终止后的动作。这就给两次读取提供了可见性保证。这条规则也解释了为什么在第一行打印之后重用同一个数组很安全。主线程读完才启动工作线程，两个动作有确定的先后次序。

删掉第二次等待，改成启动后立刻检查 `done[0]`，这条保证就用不上了。即使把标记换成能让别的线程及时看到的 `volatile` 字段，读到假也分不出还在扫描和已经失败。可以反过来想，假如后台每处理一行就写一次进度，主线程想在导出过程中刷新进度条，最后一次等待能保护这些中途读取吗？它来得太晚了。中途读取需要另行同步，比如用原子计数器公布进度。进度到了预期行数，最后一次写盘仍有可能失败。

如果启动和等待分属两个组件，创建方可以在 `start()` 成功后再交出线程。需要限时时，注意 `join(Duration)` 对未启动的线程会抛出 `IllegalThreadStateException`，返回假则表示线程尚未终止。把等待改成这个重载，调用者就得分别处理启动错误和时间用尽。

如果主线程在等待中收到中断请求，`join()` 会抛出 `InterruptedException` 并清除等待者的中断状态。此时无法从这次等待推断导出是否完成。允许向上传递时可以照例抛出。若只想记录当前线程的状态，用 `isInterrupted()`，静态方法 `Thread.interrupted()` 会顺手清掉当前线程的标志。

## 重试时要换掉什么

假设第二行触发了一次重试。第一行和第二行的线程都满足 `isAlive() == false`，只有第一行的线程还能启动。对已终止的对象再次调用 `start()` 会抛异常。重新创建线程时，行数和错误记录也应按尝试分开。否则第二次查询成功，错误栏里可能还挂着第一次的异常。

连日志里的线程名也容易误导。给构建器指定起始编号，再连续取出两份工厂，每份都会拿到一份计数器副本，两次新建的线程可能都叫 `export-1`。排查同一次导出时，记录报表编号和尝试次数，才能把每次提交与相应的结果对上。

重试前还要看看上次写到了哪里。假设导出到一半才失败，重新启动一条线程并不会清掉写了一半的文件。若收件人按文件名读取，可以让每次尝试各写一份临时文件，通过检查后再发布选中的那一份。这样读者就不用猜哪个版本写完了。

实际接口可以让任务直接返回行数，用 `Future.get()` 领取。正常返回零表示计算交出了零，任务抛错会经 `ExecutionException` 传给调用者。要是任务内部捕获了打开文件的错误，又把零当作兜底值返回，调用方仍然会寄出空报表。值得加进回归测试的就是这种情况，故意让打开文件失败，检查最终有没有发出那封“查询成功，今天零单”的邮件。

## Java SE 25 参考资料

[Thread 的启动、等待与中断](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)、[Thread.Builder 的计数器](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.Builder.html)、[JLS 17.4.5 的先行发生关系](https://docs.oracle.com/javase/specs/jls/se25/html/jls-17.html#jls-17.4.5)、[Thread.State 的状态含义](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.State.html)、[Future 的结果与异常](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/Future.html)。
