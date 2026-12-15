---
title: "Roaring 位图省不省内存，要看整数怎样聚在一起"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "同样存六千个整数，Roaring 位图可能只用一个容器，也可能分散到六千个容器。通过高低位拆分和四组确定数据，计算数组、位图与连续段的容器负载，解释四千零九十六这个阈值的适用范围，并区分序列化数据、目录开销、堆内存和实际查询成本。"
tldr: "Roaring 的空间取决于每个高16位分块的基数与连续段数；4096只是数组与位图的负载交点，不能覆盖Run，也不等于总内存分界。"
taxonomies:
  tags: ["数据结构", "位图", "性能优化"]
keywords: ["Roaring Bitmap", "Run Container", "局部基数", "序列化负载"]
---

给搜索结果存一组整数 ID，普通位图会为整数范围里的每一个位置准备一位。范围很大、实际 ID 很少时，许多位都空着。Roaring 位图把范围切成小块，每块根据其中整数的分布选择表示方式。

Roaring 的格式规范和 Java 实现说明都能帮助回答一个选型问题：只知道“有六千个 ID”，能不能估计它有多省内存？还不够。六千个 ID 是聚在一起、连续出现，还是散布到很多小块，结果会差很多。

## 一个整数分成找块的位置和块内位置

标准 32 位 Roaring 把无符号整数的高 16 位作为块的键，低 16 位作为块内位置。一个块最多容纳 65536 个不同整数，只为非空块保存容器。

例如 `0x30FA1D08` 的高位是 `0x30FA`，低位是 `0x1D08`。可以这样拆分：

```python
value = 0x30FA1D08
high = value >> 16
low = value & 0xffff
assert (high << 16) | low == value
```

高位要右移，不能用对 65536 取余来取得；取余得到的是低位。把这一步弄反，就无法用高位目录找到正确的容器。

每个容器只处理自己的低位集合。整张位图的元素数叫总基数，某个容器里有多少个值叫局部基数。选择容器主要看后者，因此总元素数相同，并不表示容器构成相同。

## 4096 来自两个负载公式相等

稀疏块可以用有序数组保存低位。每个低位占 2 字节，k 个值的数组负载就是 `2 × k` 字节。

稠密块可以用固定大小位图，65536 位恰好是 8192 字节。两者在 `k = 4096` 时负载相等。格式规范对非 Run 容器使用的规则是：基数不超过 4096 用数组，超过 4096 用位图。

这里比较的是容器数据负载。还没有算块的键、基数描述、偏移、格式标识，更没有算语言运行时的对象头和数组容量。不能把 8192 字节说成整张 Roaring 对象的最大尺寸。

## 连续段多长，是另一条判断轴

如果一个块里保存 0 到 5999，数组需要 12000 字节，位图需要 8192 字节。但它其实只有一段连续整数。Run 容器用段起点与长度描述连续范围，一段就能表达这组数据。

按标准序列化格式，Run 容器先存 2 字节段数，每段用两个 16 位数记录起点及长度信息。因此 r 段的容器负载是 `2 + 4 × r` 字节。长度字段保存的是“段长减一”，例如起点为 0、长度字段为 5999，表示 6000 个值。

同样 6000 个整数，若改成 0、2、4 一直到 11998，每个数都单独成段。Run 负载会变成 24002 字节，反而不如 8192 字节的位图。于是不能把“多于 4096 个值”简单理解为“任何情况下都应该用位图”：长连续段还可能适合 Run。

## 用同样的元素数比较四种分布

下面计算四个集合。每组都是 6000 个不同的 32 位整数，程序只统计容器负载；它没有调用 Roaring 库，也没有测量查询时间或进程内存。

```python
from collections import defaultdict

def costs(values):
    chunks = defaultdict(list)
    for x in sorted(set(values)):
        chunks[x >> 16].append(x & 0xffff)
    array_or_bitset = run_allowed = 0
    for low in chunks.values():
        count = len(low)
        runs = 1 + sum(b != a + 1 for a, b in zip(low, low[1:]))
        base = 2 * count if count <= 4096 else 8192
        array_or_bitset += base
        run_allowed += min(base, 2 + 4 * runs)
    return len(chunks), array_or_bitset, run_allowed

sets = {
    'clustered_contiguous': range(6000),
    'clustered_even': range(0, 12000, 2),
    'spread_contiguous': ((i << 16) + j for i in range(100) for j in range(60)),
    'one_per_chunk': (i << 16 for i in range(6000)),
}
for name, values in sets.items():
    chunks, base, best = costs(values)
    print(name, 'containers=', chunks, 'base_payload=', base, 'run_min_payload=', best)
assert 0x30FA1D08 >> 16 == 0x30FA
assert 0x30FA1D08 & 0xffff == 0x1D08
```

得到的结果：

```text
clustered_contiguous containers= 1 base_payload= 8192 run_min_payload= 6
clustered_even containers= 1 base_payload= 8192 run_min_payload= 8192
spread_contiguous containers= 100 base_payload= 12000 run_min_payload= 600
one_per_chunk containers= 6000 base_payload= 12000 run_min_payload= 12000
```

四组分别代表一个块中的连续值、一个块中的偶数、100 个块各 60 个连续值，以及 6000 个块各一个值。

连续的一块只需一段，所以 Run 负载为 6 字节。分散到 100 个块的连续值，每块都要有自己的段数与段记录，容器负载合计是 600 字节。每块一个值时，数组比单段 Run 更省，6000 个容器的数组负载一共 12000 字节。

最后一列是在允许三种表示时，逐容器选最小负载得到的计算值。它没有模拟库的容器转换策略，也没有加入因 Run 而改变的全局格式头，不能当成真实库最终序列化尺寸。特别是 6000 个小容器，其描述和目录开销都必须另外计入。

## 空间公式不能直接决定执行成本

做交集时，两块都有同样的高位键，才需要进一步比较低位内容。位图容器之间可以按机器字做按位操作，两个数组则可以沿有序值比较，数组与位图也有对应的处理方式。容器选择既改变空间，也改变要执行的操作。

更小的序列化文件不保证每一种查询都更快。实际还要看交并差的组合、更新频率、分布变化和实现。若 ID 可以重新编码，编码是否保持局部聚集也会影响容器数量，但这种重编码必须先满足业务的映射与顺序需求。

Java 实现还提醒：对含 Run 的位图执行变更后，容器并不总会立刻转回当前更省的类型；`runOptimize()` 有时可以进一步缩小表示。因此应记录测试前做过哪些优化，以及测量的是序列化字节还是堆内存。

评估自己的数据时，需要统计非空块数、每块基数与连续段数，并用目标库测序列化尺寸和主要操作。这样测到的变化才能对应到具体数据形状，而不只剩一句“Roaring 很省”。

## 出处

- RoaringBitmap 项目：[RoaringFormatSpec](https://github.com/RoaringBitmap/RoaringFormatSpec)，Standard 32-bit、Descriptive header 与 Container storage。
- RoaringBitmap 项目：[Java 实现说明](https://github.com/RoaringBitmap/RoaringBitmap)，容器与 `runOptimize()` 的使用边界。
- 阅读起点：《不深入而浅出 Roaring Bitmaps 的基本原理》。其历史原文页面已失效，格式细节可查上述项目规范。本文的四组分布与负载计算为合成分析，不是原文或项目 benchmark。
