---
title: "List<Integer> 为什么不能传给 List<Number>"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-14"
description: "把整数列表交给一个能写入 Double 的方法，会破坏什么约定？用一次列表追加理解泛型不变性，再看 PECS 能保证什么，以及为什么同一列表传两次也能编译。"
tldr: "源用 extends，目标用 super。类型匹配后，还要看目标能否追加、写入会不会改变正在遍历的源列表。"
taxonomies:
  tags: ["Java", "Java 泛型"]
keywords: ["Java 泛型", "Java", "List<Integer> 为什么不能传给 List<Number>"]
---

假设手上有一份 `List<Integer>`，另一个方法接收 `List<Number>`，往里加一个 `Double`。如果能把前者直接传进去，方法返回后，原来的调用者还能放心地把每个元素当成 `Integer` 吗？

## 用一次非法写入理解不变性

假设 `List<Number> numbers = integers` 被允许，那么 `numbers.add(1.5)` 也应合法，因为 `Double` 是 `Number` 的子类型。此时两个变量指向同一个列表。通过 `numbers` 加进去的小数，随后就会被当成整数来读。这解释了为什么 `Integer` 是 `Number` 的子类型，`List<Integer>` 却不能直接赋给 `List<Number>`。

如果方法只需要从源列表取得数字，参数可使用 `List<? extends Number>`。它可以读出 Number，却不能随意写入一个 Integer 或 Double：实际列表可能装的是另一种 Number 子类型。这里不能把“不能随意添加”夸大为对象彻底不可变，删除等操作也要看具体接口和实例。[1]

## 让源产生，让目标接收

下面的方法把源列表的元素逐项追加到目标末尾。假定目标支持追加这些元素，两个列表不共享可变的底层结构，复制期间也没有其他写入。

```java
static <T> void copy(List<? extends T> src, List<? super T> dst) {
    for (T value : src) dst.add(value);
}
```

用 `List<Integer>` 作源，用 `ArrayList<Number>` 作目标，令 `T` 为 `Integer`，整数就能逐个放进数字列表。反过来读一个 `List<? super Integer>`，通常只能保证读到 `Object`，里面原本就可能有小数。[1]

这就是 PECS（Producer Extends、Consumer Super）。这个方法从源读出 T，向目标写入 T。换个方法，原来的目标也可以成为数据源。

## 能通过编译的自我追加

设 `xs` 是装着 `[1, 2]` 的 `ArrayList<Integer>`。把它同时用作源和目标，调用 `copy(xs, xs)`，编译器会接受。循环第一次追加后，列表已经变成 `[1, 2, 1]`。迭代器继续读取时可能抛出 `ConcurrentModificationException`，刚才的追加不会自动回滚。[2] 这种检测只尽力而为，不能指望异常替你阻止误用。

如果接口允许重叠，先用 `new ArrayList<>(src)` 保存源列表的快照，再遍历快照向目标追加。这样复制 `[1, 2]` 到自身会得到 `[1, 2, 1, 2]`。只判断 `src != dst` 仍可能遗漏共享同一底层列表的 `subList` 视图。[2]

快照只复制元素引用，目标依然要支持追加。例如把 `List.of()` 当作目标，写入第一个元素时就会抛出 `UnsupportedOperationException`。[3] 设计复制接口时，读写方向写进泛型签名，能否重叠、是否允许追加则写进方法约定。

参考资料：

[1] [Oracle Java Tutorials：Guidelines for Wildcard Use](https://docs.oracle.com/javase/tutorial/java/generics/wildcardGuidelines.html)
[2] [Java 21 · ArrayList 迭代器与 subList](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayList.html)
[3] [Java 21 · List 的可选操作和不可修改列表](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/List.html)
