---
title: "List<Integer> 编译通过，为什么取值时才 ClassCastException"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "某个变量声明成 List<Integer>，并不代表运行时容器会对每次写入都检查 Integer。如果另一段代码通过原生类型或不安全转换污染了同一个列表，错误可能直到取值时才出现。泛型擦除解释了检查为什么延后，也说明 unchecked 警告为何不能只为了让编译安静就屏蔽。"
tldr: "原生类型写入可污染泛型容器，类型转换失败常在后续读取暴露；unchecked 警告需要可说明的安全依据。"
taxonomies:
  tags: ["Java", "类型擦除"]
keywords: ["类型擦除", "Java", "List<Integer> 编译通过"]
---

某个变量声明成 List<Integer>，并不代表运行时容器会对每次写入都检查 Integer。如果另一段代码通过原生类型或不安全转换污染了同一个列表，错误可能直到取值时才出现。泛型擦除解释了检查为什么延后，也说明 unchecked 警告为何不能只为了让编译安静就屏蔽。

## 错误写入与报错位置可以分离

```java
List<Integer> values = new ArrayList<>();
List raw = values;
raw.add("wrong");
int value = values.get(0);
```

这个故意错误的片段会产生不安全使用警告。通过原生 List 写入字符串后，末行按 Integer 读取时会触发类型转换失败。看见异常出在读取位置，不意味着错误一定发生在那里；污染可能来自更早、更远的一次写入。

Oracle 文档说明，擦除会把类型参数替换为界限或 Object，并在必要处插入类型转换。[1] 因此编译器维持的静态约束，并不是每个运行时容器都保存一份独立的元素类型检查器。

## 擦除也不表示所有类型信息都不存在

类文件签名、反射可见的声明信息，与运行时对象逐元素检查是不同层次。不能从“泛型擦除”推出“任何地方都拿不到泛型声明”，也不能从“反射能看见签名”反推“这个列表里的每个元素已经被验证”。

修复时应尽量切断原生类型和未经检查的转换。如果确实需要对接动态数据，边界处应显式验证内容，再交给有类型约束的内部接口；只强转外层容器，通常没有逐个验证里面的元素。

## 屏蔽警告需要可解释的不变量

某些底层实现会在严格封装下使用数组或转换，但此时必须说明为什么不会被写入错误类型，以及谁能访问那块存储。SuppressWarnings 本身既不插入检查，也不建立这个保证。

排查 ClassCastException 时，沿着这个对象的别名查找原生类型写入、不安全转换和动态边界，比在 get 周围再包一层强制转换更接近问题来源。

参考资料：

[1] [Oracle Java Tutorials：Type Erasure](https://docs.oracle.com/javase/tutorial/java/generics/erasure.html)
[2] [Oracle Java Tutorials：Non-Reifiable Types](https://docs.oracle.com/javase/tutorial/java/generics/nonReifiableVarargsType.html)
