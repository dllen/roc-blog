---
draft: false
title: "先等再启动，为什么 join 没等到结果？"
date: "2026-12-15"
slug: "java-thread-join-before-start"
extra:
  update_date: "2026-12-15"
description: "报表要等后台填好行数。把等待放进公共方法后，偶尔读到默认值 0。把启动刻意挪到第一次等待之后，能稳定复现这个顺序。无参 join 在目标还没启动时就能返回。第一次打印时甚至没有写入者。第二次紧跟 start，线程终止后再读，普通数组里的 7 也能看见。"
tldr: "如果启动权在另一个组件手上，先交接一个已启动的线程，或直接用完成信号。这里讨论无参重载，带 Duration 的版本对未启动线程有不同约定。"
taxonomies:
  tags: ["Java", "线程生命周期"]
keywords: ["Thread.join", "线程生命周期", "join before"]
---

报表要等后台填好行数。把等待放进公共方法后，偶尔读到默认值 0。把启动刻意挪到第一次等待之后，能稳定复现这个顺序。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    int[] rows = {0};
    var t = new Thread(() -> rows[0] = 7);
    t.join();
    IO.println(rows[0]);
    t.start();
    t.join();
    IO.println(rows[0]);
}
```

运行结果

```text
0
7
```

无参 join 在目标还没启动时就能返回。第一次打印时甚至没有写入者。第二次紧跟 start，线程终止后再读，普通数组里的 7 也能看见。

如果启动权在另一个组件手上，先交接一个已启动的线程，或直接用完成信号。这里讨论无参重载，带 Duration 的版本对未启动线程有不同约定。

---

参考 [Java SE 25 · Thread.join](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.html)。
