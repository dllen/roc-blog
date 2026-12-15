---
title: "迁移测试全绿，为什么新客户端仍可能不兼容"
date: 2026-12-10
draft: false
extra:
  update_date: 2026-12-10
description: "把旧测试完整搬到新实现，仍可能遗漏性能和协议约束。通过一个可运行的字符串编解码反例，解释双方同错为何能通过往返测试，并给出功能、字节兼容、性能与取消行为分别应由什么证据验收的方法。"
tldr: "往返测试验证一对实现是否自洽；协议兼容还需要独立字节样例或真实对端，性能与取消语义也要分别验收。"
taxonomies:
  tags: ["软件测试", "协议", "性能", "软件迁移"]
keywords: ["迁移验收", "往返测试盲区", "Kafka 字符串编码", "独立测试判据"]
---

Confluent 工程师 Andrew Schofield 在2026年11月的客户端迁移复盘中记录过一个问题：Java 测试随客户端一起迁到 Rust，测试通过了，网络循环却每轮执行一次 sleep，直到性能测试才暴露。原文没有说明休眠时长和加入它的动机。

这件事对迁移验收的提示很具体：旧测试表达过的预期可以继续检查；旧测试从未表达的预期，需要另外补上。协议兼容还有一种更隐蔽的情况——**编码器与解码器可以用同一种方式出错，往返之后仍然拿回原值。**

## 两个错误实现可以互相配合

设 E 是编码器，D 是解码器。往返测试通常检查：

```text
D(E(x)) == x
```

这个关系有用，但它没有规定 E(x) 必须是哪一串字节。双方约好一套私有格式，也能满足它。

以 Kafka 请求头中的 ClientId 为例。固定看 Apache Kafka 4.0.0 的字段定义：它是可空字符串，但即便请求头采用 flexible 格式，这个字段仍使用传统的两字节长度前缀。这里先只看非 null 的值。

对于 `rust`，长度是4，预期字节为：

```text
00 04 72 75 73 74
```

若误用 compact 字符串格式，长度编码成 N+1 的无符号变长整数。这个短字符串会变成：

```text
05 72 75 73 74
```

两者的差别来自字段契约。不能因为“整个请求头支持 flexible”，就把每个字符串字段都换成 compact 编码。

下面是特意写错的一对教学函数，用 Python 3 标准库即可运行。编码器使用 compact 式的一字节前缀，解码器也按相同格式理解。它们只处理 UTF-8 字节长度小于127的字符串，不包含 null，也不实现一般变长整数。

```python
def wrong_encode(value):
    body = value.encode("utf-8")
    if len(body) >= 127:
        raise ValueError("demo accepts fewer than 127 UTF-8 bytes")
    return bytes([len(body) + 1]) + body

def wrong_decode(data):
    size = data[0] - 1
    if size < 0 or len(data[1:]) != size:
        raise ValueError("invalid demo frame")
    return data[1:].decode("utf-8")

# 预期值按字段契约固定，不调用待测编码器生成。
fixtures = {
    "": b"\x00\x00",
    "rust": b"\x00\x04rust",
    "中": b"\x00\x03\xe4\xb8\xad",
}
roundtrips = sum(wrong_decode(wrong_encode(v)) == v
                 for v in fixtures)
byte_matches = sum(wrong_encode(v) == expected
                   for v, expected in fixtures.items())
print("roundtrips:", roundtrips, "/", len(fixtures))
print("byte_matches:", byte_matches, "/", len(fixtures))
print("actual:", wrong_encode("rust").hex(" "))
print("expected:", fixtures["rust"].hex(" "))
```

实际运行输出：

```text
roundtrips: 3 / 3
byte_matches: 0 / 3
actual: 05 72 75 73 74
expected: 00 04 72 75 73 74
```

这是自建反例，不是对 Confluent 故障代码的复现。第三个样例还检查了长度口径：一个“中”字占3个 UTF-8 字节，前缀不能按字符数写成1。

## 预期结果从哪里来

测试需要一个判断对错的依据，常称 oracle。这里固定的预期字节来自字段定义，独立于待测函数。若测试运行时用 `wrong_encode` 生成 expected，再拿它与 `wrong_encode` 的结果比较，就把关键判断绕开了。

固定样例、真实对端和参考实现各有作用。固定样例适合校准长度、空值和版本等规则；真实对端能检查双方是否真正理解相同协议；参考实现适合比较大量输入。往返测试和模糊测试仍然值得保留，用来扩大输入范围、检查异常与内部一致性。

独立实现也可能共享错误理解，旧实现也可能有缺陷。遇到标准、历史行为与真实对端不一致时，应记录具体版本和差异，决定保留兼容行为还是纠错。不能把参考实现的所有输出都自动当成规范。

## 功能正确，也可能多等很久

回到循环中的 sleep。一个测试如果只检查“最终返回正确结果”，就可能允许实现额外等待，然后再成功返回。

可以用一个假设模型看出量级。单个串行循环每轮处理一项，工作耗时0.2毫秒，没有并发或批处理时，理论上界为每秒5000项；若每轮额外等待2毫秒，上界变成：

```text
1 / (0.0002 + 0.002) ≈ 455 项/秒
```

这只是按假设自算的上界，不是那次客户端迁移的实测数据。实际网络循环可能批量处理、复用连接或重叠等待，因此需要在规定负载下测量，不能直接套用这个数字。

性能验收应提前明确数据大小、并发、批次、连接和机器条件，再比较吞吐、分位延迟与资源消耗。允许退化多少也应提前约定；测试后才按结果调整容差，会让验收失去约束力。

## 把迁移验收拆成能解释失败的检查

| 检查对象 | 预期依据 | 比较什么 | 常见盲区 |
|---|---|---|---|
| 已有功能 | 旧断言与需求 | 返回值、状态变化、错误 | 原来没写出的行为 |
| 协议兼容 | 固定版本规范、字节样例、真实对端 | 实际字节与交互结果 | 双方同错、版本混用 |
| 性能 | 预先规定的负载与旧实现基线 | 吞吐、分位延迟、CPU和内存 | 热路径等待、负载不一致 |
| 超时与取消 | API契约及明确的设计意图 | 返回结果、资源释放、后续状态 | 只检查抛异常，没有检查工作是否停止 |

这些检查可以沿一次典型请求展开：进入接口时验证参数与错误语义，序列化时比较协议字节，负载运行时观察等待和资源，取消以后检查后台任务是否仍在推进。

例如，“取消后不再发送请求”必须有明确契约依据。若底层协议无法撤回已经发出的请求，就应区分取消本地等待、停止后续发送，以及服务端操作是否已经生效，不能只靠方法名称猜测。

给每个迁移模块留下三项信息，后续审查会更容易：预期来自哪里，实际由谁测量，哪些情况尚未覆盖。旧测试继续守住已有行为，新增检查补上明确的契约缺口；一排绿灯才有可解释的含义。

## 出处

- Andrew Schofield：[Using Agentic AI to create the next generation of non-Java Kafka clients](https://developer.confluent.io/blog/using-agentic-ai-to-create-non-java-clients/)，2026-11-24，Some things we learnt along the way。
- Apache Kafka 4.0.0：[RequestHeader.json](https://raw.githubusercontent.com/apache/kafka/4.0.0/clients/src/main/resources/common/message/RequestHeader.json)与[Type.java](https://raw.githubusercontent.com/apache/kafka/4.0.0/clients/src/main/java/org/apache/kafka/common/protocol/types/Type.java)。字段与类型定义采用 Apache-2.0；文中教学函数独立编写，不是项目源码节选。
