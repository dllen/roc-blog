---
title: "读锁放开后，缓存还缺那一项吗？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "读缓存发现缺项，手里只有读锁。直接申请写锁可能卡住，放开读锁又会给别人留出写入时间。把另一位写者安排在这段间隙里，看看为什么得复查缺项，以及何时需要降级来保证摘要用的是刚选定的版本。"
tldr: "释放读锁会使缺项判断过期，拿到写锁应重新检查。若接着要读取同一版可变数据，持写锁时取得读锁，再释放写锁。"
taxonomies:
  tags: ["Java", "并发编程", "读写锁"]
keywords: ["ReentrantReadWriteLock","锁降级","缓存并发更新","StampedLock"]
slug: "java-read-write-locks"
draft: false
---

读锁放开后，缓存还缺那一项吗？假设线程甲负责填一份价目表。它查到缓存为空，准备写入本地留存的旧版 A。正好线程乙也在刷新同一个位置，手里有刚下载的新版 B。两边每次写入都老老实实加了写锁，最后仍然可能只剩下 A。

要找到问题，得把甲的两句话分开。“我刚才没看见价目表”，是个已经发生的事实。“现在该由我把 A 写进去”，还需要一个成立到动笔那一刻的理由。

## 为什么不能一直拿着读锁

`ReentrantReadWriteLock` 允许多人同时读，写入需要独占。读的时候发现缺项，顺势申请写锁看上去很省事。可这把锁不支持读者直接升级为写者，哪怕当前只有自己在读。手里只持有读锁时调用 `writeLock().tryLock()` 会立即失败。换成 `lock()`，当前线程会等自己归还读锁，归还读锁的那行代码偏偏还在后面。

既然读锁必须放掉，就让乙在这个空当里完整地写一次。下面的两轮实验只改变甲做决定的根据。第一轮沿用当初读到的 `missing`，第二轮在写锁里重新检查。数组里的唯一元素代表缓存槽，空值代表缺项。

把程序保存为 `Demo.java`，用 JDK 25 执行 `java Demo.java`。

```java
void fill(boolean recheck) throws InterruptedException {
    var lock = new ReentrantReadWriteLock();
    var read = lock.readLock();
    var write = lock.writeLock();
    String[] cache = {null};
    boolean missing;
    read.lock();
    try {
        missing = cache[0] == null;
    } finally {
        read.unlock();
    }
    Thread other = Thread.startVirtualThread(() -> {
        write.lock();
        try {
            cache[0] = "B";
        } finally {
            write.unlock();
        }
    });
    other.join();

    write.lock();
    try {
        if (recheck ? cache[0] == null : missing) cache[0] = "A";
        read.lock();
    } finally {
        write.unlock();
    }
    try {
        IO.println("recheck=" + recheck + " value=" + cache[0]);
    } finally {
        read.unlock();
    }
}

void main() throws InterruptedException {
    fill(false);
    fill(true);
}
```
```text
recheck=false value=A
recheck=true value=B
```

这里的 `join()` 专门让乙赶在甲取得写锁前结束。若把这次等待挪到甲的第一段读锁里，乙拿不到写锁，甲又在等乙退出，程序就卡住了。实际缓存没有理由主动等待乙。只要调度允许这段先后次序，代码就得经得起它。

第一轮里，甲即使能看见 B，也只检查早就记下的那个布尔值。第二轮重新查同一个槽，乙填好的 B 保住了。两次写入从未同时发生。错误出在甲把读锁保护期间得到的答案带出了那段时间。

复查的内容取决于填表规则。如果允许“有就沿用”，检查非空够了。如果承诺“版本只能往前走”，拿到写锁还要比较版本号。反过来，要是甲拿着更新的版本 C，发现有值就退出，也会错过一次该做的刷新。耗时的下载可以放到锁外，决定是否安装下载结果的检查要和写入留在同一次保护里。

## 为什么写完又加了一把读锁

注意 `read.lock()` 的位置。甲拿着写锁时就取到读锁，接着释放写锁，这叫锁降级。此后其他读者可以跟甲一起读，新的写者还得等甲松手。方向掉个头就不行了，开头那个死等的例子恰好是反过来做。

要是把两行交换，甲放下写锁后才去拿读锁，第三位写者就有机会插进来。假设甲选中了 B，准备给它算摘要，第三位写者改成 C，甲下一次读就可能拿 B 的版本号配上 C 的摘要。降级保住了这段连续读取的时间。程序只安排了甲和乙，第三位写者是用来推演这两行顺序的假设。

这个例子里的字符串不可变，其实还有更省事的选择。在写锁内把最终选中的字符串赋给局部变量，放锁后拿它算摘要。外面就算换了新字符串，手里的旧版也不会变。若实际缓存是一张原地编辑的表，只保存表的引用就没有这个好处。可以在锁内复制摘要所需的几列，或者降级后读完它们，把耗时的排版和输出放到锁外。

## 代码审查时看哪一把锁

上面的推理有个前提，所有修改价目表的入口都遵守同一套加锁约定。另一处代码若只写了 `synchronized (lock)`，拿到的是对象监视器，拦不住通过 `write.lock()` 进来的写者。即使变量指向同一个对象也不行。

还有一种藏得更深的情况。外层调用者已经拿了读锁，内层又拿了一次。内层执行一次 `unlock()` 后，同一线程仍持有外层那一次读锁。排查时用 `getReadHoldCount()` 查看当前线程的层数。全局的 `getReadLockCount()` 计入重复获取，看到二也可能只有一个读者。

递归调用遇上超时更难排查。每次成功获取都得由持有者在相应的 `finally` 里归还。超时处理线程没有权力替另一条线程释放这把读写锁。若打算在等写锁时响应中断，可以用 `lockInterruptibly()`，把释放的 `try` 块放在它成功返回之后。等锁时抛了中断异常，这一层就没拿到锁。

若代码用的是 `StampedLock`，需要另查转换结果。有效读标记对应唯一读锁时，`tryConvertToWriteLock` 可以直接转成写锁。失败返回零，原来的读锁依旧要处理。把返回值放到临时变量，成功才换掉旧标记。若最终仍要放掉读锁、重新申请写锁，就又回到甲的处境，动笔前得再看一次价目表。

有些价目表把版本号和金额拆成两个字段，想用 `StampedLock` 做乐观读。做法是先取一个标记，把两个字段读到局部变量，验证标记有效后才使用这组数。中间有人拿过写锁，即使什么都没改就走了，校验也会失败。遇到这种情况，可以改持读锁重新取数。别在验证之前把第一遍读出的报价发出去，重读只能修正手里的数字。

## Java SE 25 参考资料

[ReentrantReadWriteLock 的重入与降级](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.html)、[Lock 与对象监视器](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/Lock.html)、[写锁的中断与释放](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.WriteLock.html)、[读锁的持有责任](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.ReadLock.html)、[StampedLock 的模式转换](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/locks/StampedLock.html)、[Thread.join 的等待行为](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)。
