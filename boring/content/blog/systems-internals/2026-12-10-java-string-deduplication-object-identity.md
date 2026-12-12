---
title: "开启字符串去重后，为什么两个 String 的 == 还是 false"
date: "2026-12-10"
description: "开启字符串去重以后，两个内容相同的 String 仍然可能在 == 比较中得到 false。这并不说明去重没有生效：垃圾收集器可以共享字符串背后的内容存储，而保留两个 String 对象各自的身份。若把内存去重理解成所有引用都变成同一个对象，就会误读它的保证。"
tldr: "后台字符串存储去重保留 String 对象身份；intern 返回规范引用，两者不能用同一个身份测试验收。"
taxonomies: {"tags": ["Java", "字符串去重"]}
keywords: ["字符串去重", "Java", "开启字符串去重后"]
draft: false
slug: "java-string-deduplication-object-identity"
extra:
  update_date: "2026-12-10"
aliases:
  - "/blog/java-string-deduplication-object-identity/"
---

开启字符串去重以后，两个内容相同的 String 仍然可能在 == 比较中得到 false。这并不说明去重没有生效：垃圾收集器可以共享字符串背后的内容存储，而保留两个 String 对象各自的身份。若把内存去重理解成所有引用都变成同一个对象，就会误读它的保证。

## 省的是哪一层

OpenJDK JEP 192 对最初的字符串去重设计说得很明确：去重的是背后的字符数组，而不是 String 对象本身；改变对象身份会破坏程序可观察的语义，例如同步所依赖的身份。[1]

因此两个不同对象即使共享内容存储，`a.equals(b)` 可以为 true，`a == b` 仍可为 false。这里引用 JEP 的历史设计来说明保证边界，具体 JDK 中底层存储表示和收集器支持，应按相应实现判断，不能把旧文档里的 char 数组布局直接当成所有版本的内部结构。

## intern 返回的是规范引用

String.intern 的契约是返回该字符串内容的规范表示。[2] 如果需要使用这个返回值，应显式保存或比较它；对 a 调用 `a.intern()` 而丢弃结果，不会把已有变量 a 和其他持有者手里的引用自动改写。

这与后台共享内容存储不同。一个涉及应用拿到什么引用，另一个力求在不改变对象身份的条件下减少重复存储。两者都可能与字符串有关，却不能用同一条 == 断言验收。

## 收益取决于候选与内容重复

大量不重复的字符串并不会因为开了去重就产生大量可共享内容。JEP 还讨论了维护查找表等成本，重复机会少时，额外成本甚至可能抵消收益。[1] 旧文章里的一组平均占比不能保证任何具体应用节省相同比例。

评估时应分别观察实际重复内容、存活特征、去重统计与资源成本。要判断业务相等性，继续使用合适的内容比较；要判断内存收益，观察内存和运行时证据。对象身份测试不是内容存储去重的计量工具。

参考资料：

[1] [OpenJDK JEP 192：String Deduplication in G1](https://openjdk.org/jeps/192)
[2] [Java SE 21：String.intern](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html)
