---
title: "只换了一个 Java 常量，为什么新旧代码能同时跑在一个进程里？"
date: 2026-12-14
draft: true
extra:
  update_date: "2026-12-14"
description: "一个 Java 程序同时打印出旧上限和新上限，两处都引用同一个库里的字段。只重新编译库，保留调用方不动，再用字节码查看两条取值路径，就能解释替换依赖为什么没有更新所有使用者的行为。"
tldr: "编译期常量的值可以进入调用方的字节码。只替换库时，字段引用和方法调用可能读到不同版本的值。"
taxonomies:
  tags: ["Java", "字节码"]
keywords: ["Java", "字节码", "常量内联"]
---

导入程序的批量上限从 10 调到了 20。换完库，进程也重启过了，日志里却同时出现了 10 和 20。排查之前，可以先用两个很小的 Java 文件复现一次。

## 把两个数从同一个地方取出来

下面两个类分别保存为 `Limits.java` 和 `Client.java`，放在同一个空目录里。

```java
public class Limits {
    public static final int SIZE = 10;
    public static int current() { return SIZE; }
}
```

```java
public class Client {
    public static void main(String[] args) {
        System.out.println(Limits.SIZE);
        System.out.println(Limits.current());
    }
}
```

同时编译两个类，运行 `java Client`，两行都是 10。现在只把 Limits 里的 10 改成 20，执行 `javac Limits.java`，再启动一次 `java Client`。这回第一行还是 10，第二行变成了 20。

## 顺着字节码找那个 10

用 `javap -c Client` 查看调用方。第一次打印前，可以看到把整数 10 直接压栈的 `bipush`。第二次打印前，则有调用 `Limits.current` 的 `invokestatic`。

`SIZE` 是用常量表达式初始化的 final 基本类型变量。编译 Client 时，第一处引用的值就已经确定。重启进程会重新装入这份 Client 字节码，里面仍然写着 10。

方法体也用到了同一个常量，但它在 Limits 里。重编译 Limits 时，方法体里的值已经跟着变成 20。最后重新执行 `javac Client.java` 再运行，两行才一起变成 20。

## 发布测试要保留一份旧调用方

每次都把所有模块清空再重编译，这个问题会从测试里消失。若真实用户可以只升级依赖，测试就需要留下一份由旧版库编译出来的调用方，在新进程中只换库运行一次。

也别把所有 `static final` 字段都归为同一类。例如用方法调用初始化的整数不符合这里的常量表达式条件。要经常调整的限额，最好让调用方通过方法或明确的配置接口读取。已经分发出去的旧调用方若嵌入了旧值，后来新增一个方法也不会自动改写它。

## 参考资料

[JLS 21 §13.4.9](https://docs.oracle.com/javase/specs/jls/se21/html/jls-13.html)
