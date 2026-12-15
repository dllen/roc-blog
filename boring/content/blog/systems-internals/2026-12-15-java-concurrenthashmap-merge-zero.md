---
draft: false
title: "余额已经归零，为什么活跃账户数没减？"
date: "2026-12-15"
slug: "java-concurrenthashmap-merge-zero"
extra:
  update_date: "2026-12-15"
description: "有些报表直接拿映射的大小当活跃账户数。试着给两个账户各冲回全部余额，一个留下零，另一个在归零时返回空引用。求和得到零仍会留下键。第二个合并函数返回 null，映射才被移除。两边净余额相同，对是否存在账户的回答却不同。"
tldr: "若开户记录本身就有价值，应保留零并按余额筛选。只有缺失和清零业务上等价时才适合删键。"
taxonomies:
  tags: ["Java", "并发容器"]
keywords: ["ConcurrentHashMap.merge", "并发容器", "merge zero"]
---

有些报表直接拿映射的大小当活跃账户数。试着给两个账户各冲回全部余额，一个留下零，另一个在归零时返回空引用。

在 JDK 25 下把下面的代码保存为 `Demo.java`，运行 `java Demo.java`。

```java
void main() throws Exception {
    var m = new ConcurrentHashMap<String, Integer>();
    m.put("A", 1);
    m.put("B", 1);
    m.merge("A", -1, Integer::sum);
    m.merge("B", -1, (a, b) -> a + b == 0 ? null : a + b);
    IO.println(m.containsKey("A"));
    IO.println(m.containsKey("B"));
}
```

运行结果

```text
true
false
```

求和得到零仍会留下键。第二个合并函数返回 null，映射才被移除。两边净余额相同，对是否存在账户的回答却不同。

若开户记录本身就有价值，应保留零并按余额筛选。只有缺失和清零业务上等价时才适合删键。

---

参考 [Java SE 25 · ConcurrentHashMap.merge](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html)。
