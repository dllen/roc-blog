---
title: "G1 堆明明还有空间，为什么一个大数组就分配失败"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-14"
description: "G1 分配大数组时，堆的总空闲量可能够用，却找不到足够长的连续空间。判断时先算上数组头和对齐填充，再看需要几个连续的 region。"
tldr: "HotSpot 21u 按对齐后的对象总大小判断，严格超过半个 region 才按巨型对象分配。跨区时还需要足够多的连续空闲区。"
taxonomies:
  tags: ["Java", "G1 GC"]
keywords: ["G1 GC", "Java", "G1 堆明明还有空间"]
---

G1 堆明明还有空间，为什么偏偏放不下一个大数组？假设堆划分成许多等大的区域（region），现在只剩三个空区，中间各隔着一个已占用的区。要放下一个需要连用三个区的数组，这三个空区必须挨在一起才行。

## 数组正好占半个区，走哪条路径

Java 21 的 G1 指南把达到或超过半个 region 的对象称为巨型对象（humongous object）。[1] 等号在这里值得单独看。HotSpot 21u 的 `is_humongous` 比较的是对象占用的堆字数和一个区堆字数的一半，用的是严格大于（`>`）。恰好相等时，这个判断返回 false。[3][4]

假设一个区是 1 MiB，半区就是 512 KiB。若整个数组对齐后正好占 512 KiB，它仍在普通分配一侧。若光是元素就有 512 KiB，再加上数组头、按要求对齐，总大小就超过了半区。排查临界值时，用运行版本的对象布局来算。

## 三个空区为什么放不下一个数组

巨型对象直接占用老年代里一段连续的区。[1] 设每个区大小为 R，对象总大小为 2.2R，向上取整就需要连续三个区。开头那种“空、占、空、占、空”的布局，空闲总量为 3R，最长连续空闲却只有 1R。

即使找到连续三个区，这个对象也会留下 0.8R 的尾部空间。对象还活着时，其他对象用不上这块空间。[1] 一批刚超过整区大小的数组可能因此浪费大量空间。

## Full GC 之后还要看什么

为了找出连续空区，G1 可能在堆耗尽之前就触发 Full GC。回收后若仍凑不齐所需的连续空间，分配依然可能失败。[2]

把区调大，部分对象可能就低于巨型对象门槛了，但分配与回收的粒度也会改变。先看大数组的大小分布和存活时间，再决定拆分数据、减少临时副本还是调整配置。

## 同样少掉 0.1R，哪一次能省下一个区

还是那批 2.2R 的数组。压缩到 2.1R 后，每个数组依旧占三个区，省下的 0.1R 全落在最后一个区的尾部。压到 2R 时，每个数组才少占一个区，对连续空间的要求也从三个区降到两个。

如果目标是缓解连续分配失败，比较优化前后的数组大小时，给每个样本多算一列“需要几个连续区”。同样少掉 0.1R，跨过整区边界的那一次才改变了这个数字。

参考资料：

[1] [Java 21 G1：Humongous Objects](https://docs.oracle.com/en/java/javase/21/gctuning/garbage-first-g1-garbage-collector1.html)
[2] [Java 21：Garbage-First Garbage Collector Tuning](https://docs.oracle.com/en/java/javase/21/gctuning/garbage-first-garbage-collector-tuning.html)
[3] [HotSpot 21u · is_humongous 与 humongous_threshold_for](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/hotspot/share/gc/g1/g1CollectedHeap.hpp)
[4] [HotSpot 21u · 以 HeapRegion 的 GrainWords 初始化阈值](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/hotspot/share/gc/g1/g1CollectedHeap.cpp)
