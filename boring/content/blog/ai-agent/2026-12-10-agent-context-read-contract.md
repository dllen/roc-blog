---
title: "Agent 少读上下文，哪些东西必须一起保住"
date: 2026-12-10
draft: false
extra:
  update_date: 2026-12-10
description: "把长上下文换成目录、选读和差分，能减少重复传输，也会引入版本与读取状态问题。用数组重排和部分读取的反例，区分地址、内容版本与必读集合，说明差分恢复为何不能代替读取要求，以及回执丢失后为何不能直接重做工作。"
tldr: "地址定位值，版本绑定内容，读取记录覆盖所选范围；三者不能互相替代。恢复材料时还要保留原操作身份。"
taxonomies:
  tags: ["AI Agent", "上下文工程", "可靠性"]
keywords: ["渐进读取", "上下文差分", "JSON Pointer", "读取范围", "上下文恢复"]
---

一个 Agent 要修改报表程序。完整任务里有目标、验收条件、允许修改的范围，以及很长的历史讨论。如果每次决定都把全部历史重新送入上下文，成本容易上升。LoopX 的公开渐进读取设计把完整材料保存下来，让 Agent 沿目录和地址读取当前所需内容，同时保留差分与恢复入口。

这类接口能否可靠工作，需要分别回答三个问题：**读的是哪个位置、哪个版本，以及当前决定要求的内容是否已经读齐。**

## 同一个地址，可能已经换了内容

设任务中的要求是一个数组：

```json
{
  "requirements": [
    {"id": "R1", "text": "修改前检查允许写入的范围"},
    {"id": "R2", "text": "结果需要包含 CSV"}
  ]
}
```

JSON Pointer `/requirements/0` 指向第一项。它定位的是文档里的位置；数组重排以后，这个地址仍可能存在，但指向 R2。RFC6901把数组定位定义为从0开始的下标，没有赋予这个下标稳定业务身份。

因此，读取接口可以把完整内容的版本或摘要与 Pointer 一起返回。调用方继续读取时，核对是否仍为同一份捕获。若需要跨版本引用一条要求，应另外设计稳定ID及其解析规则，不能直接沿用数组序号。

路径不存在与路径存在但值为 null，也应分别处理。不存在意味着地址解析失败；null 是明确的 JSON 值。把两者都默认为空，会掩盖过期地址或字段变更。

## 差分能还原，不代表要求已进入当前上下文

假设本轮只改变了验收结果，“修改前检查允许写入的范围”保持不变。传输层可以基于已验证的完整基线，只编码变化；若 Agent 从未读到这条要求，或上下文压缩后已经无法确认它，字段未变化并不能替代必要读取。

这里有两种不同状态：存储层能否从基线还原当前材料，以及当前工作步骤是否已拿到需要的要求。前者可以用摘要和重建比较检查；后者需要结合任务阶段、必读集合和实际交付范围判断。

JSON Patch 的 `test` 操作可用于比较某个位置的预期值，例如先核对应用自定义的版本字段。RFC6902也要求按顺序处理操作，不能把失败的 patch 算成成功。但这些规则没有定义 Agent 的必读义务，更不能证明模型理解了材料。

本地应用差分还要留意失败方式：标准描述了失败语义，具体内存库是否会撤回此前的修改，需要另行确认。可以先在副本上应用并核对输出，成功后再替换已保存版本，避免半份修改被误当作新基线。这是一种实现建议。

## 某组选读结束，只说明这组结束了

假设一个读取请求只选择了 R1，响应标记 EOF。EOF 表示这次选择的内容没有下一页；R2是否读过，仍要另外记录。目录列出了两个ID，也不表示两条正文已经送达。

下面的 Python 3 示例用数组重排和一个读取集合，把这些状态分开。哈希采用本例明确约定的 JSON 序列化方式；它不是通用 JSON 规范化实现，`read_item` 也只演示数组取值，不是完整 JSON Pointer 库。

```python
import copy
import hashlib
import json

def digest(document):
    raw = json.dumps(document, sort_keys=True,
                     separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()

def read_item(document, expected_digest, index, delivered_ids):
    if digest(document) != expected_digest:
        raise ValueError("capture mismatch")
    item = document["requirements"][index]
    delivered_ids.add(item["id"])
    return item

base = {"requirements": [
    {"id": "R1", "text": "check write scope"},
    {"id": "R2", "text": "include CSV"},
]}
current = copy.deepcopy(base)
current["requirements"].reverse()
print("same_position:", base["requirements"][0]["id"],
      "->", current["requirements"][0]["id"])

try:
    read_item(current, digest(base), 0, set())
except ValueError as error:
    print("stale_read:", error)

# 这份集合只对应current这一捕获，不能直接跨版本复用。
delivered = set()
selected = [read_item(current, digest(current), i, delivered)
            for i in (1,)]
required = {item["id"] for item in current["requirements"]}
print("selected_ids:", [item["id"] for item in selected])
print("all_required_delivered:", required <= delivered)
```

实际输出：

```text
same_position: R1 -> R2
stale_read: capture mismatch
selected_ids: ['R1']
all_required_delivered: False
```

这个小例子只检查内容绑定与交付范围，没有实现分页器。`delivered` 记下一项已被读取函数返回，不能证明模型注意、理解或遵守了它。真实接口还需要决定哪些要求必须在当前步骤之前交付，并将记录绑定到捕获、选择范围和有效工作周期。

对分页读取，同样应沿同一捕获、同一选择范围继续取页。改变了选择，就不能沿用旧游标来宣称新选择也读完了。

## 恢复材料时，外部工作可能已经发生

还有一个更昂贵的误判：Agent 已发送报表，随后上下文被压缩，发送回执没有保留下来。它看不到回执，并不意味着服务端没收到报表。

恢复应先沿原操作查询状态、找回回执或确认执行结果。若远端提供幂等键，重试还要遵循该接口的作用域、有效期和参数一致性要求。只保留一个本地任务ID，并不会自动让远端请求具备幂等性。

RFC9110对自动重试的限制也体现了这个边界：非幂等方法通常不应自动重试，除非已知这次请求的语义是幂等的，或能确认原请求未被应用。若状态查询仍不确定，就应保留“结果未知”，按该操作的恢复规则处理，不能用一条猜测补成“未执行”。

完整材料的恢复入口、当前读取进度和外部操作状态，应各自有记录。找回一页材料只推进读取进度；是否需要重新执行工作，仍由操作证据决定。

## 优化是否值得，要放回整个任务比较

材料很小时，完整读取通常更容易实现。增加选读、分页和差分，就增加了版本核对、导航、补读和恢复的成本，需要有可用的完整回退路径。

比较时，可以同时记录首屏内容、后续补读、重复封装、实际模型输入与缓存、等待时间，以及是否漏读约束。文件字节变少，不能直接换算成计费 Token；保存完整文件，也不能充当当前决策已具备必要材料的证明。

一项实用的验收是故意让数组重排、基线过期、响应截断、回执丢失，再观察接口返回什么。它应能明确指出需要换版本、继续取页、补读要求或查询操作状态，而不是把所有失败都折叠成“重新开始任务”。

## 出处

- LoopX：[Agent 读上下文，也需要一套“查书”的方法](https://loopx-project.github.io/loopx/blog/zh/context-delivery/)，尤其“文件保存了什么，模型读到了什么”及恢复部分。
- IETF：[RFC6901 §4](https://www.rfc-editor.org/rfc/rfc6901#section-4)、[RFC6902 §4.6与§5](https://www.rfc-editor.org/rfc/rfc6902#section-4.6)、[RFC9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2)。这些标准分别规定定位、差分与HTTP语义；文中的读取状态设计和教学程序是基于它们的工程分析。
