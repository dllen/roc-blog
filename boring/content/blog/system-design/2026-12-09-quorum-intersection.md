---
title: "Raft 换成员：共有节点为什么还不够"
date: 2026-12-09
draft: false
extra:
  update_date: 2026-12-09
description: "旧配置和新配置共有节点，不代表它们的任意多数派都相交。通过三节点替换的反例，推导跨配置多数派相交的充要条件，解释 Joint Consensus 如何衔接两套配置，再区分集合穷举能检查的性质与完整协议仍需保障的条件。"
tldr: "普通多数派的跨配置交集判定是 q0+q1>|C0∪C1|；它能解释部分成员变更，却不能单独授权跳过 Joint。"
taxonomies:
  tags: ["分布式系统", "Raft", "一致性"]
keywords: ["Raft 成员变更", "多数派交集", "Joint Consensus", "quorum 充要条件"]
---

把投票节点从 `{a,b,c}` 换成 `{b,c,d}`，看起来只换了一个位置，三台机器里还保留了两台。但旧配置可以由 `{a,b}` 形成多数派，新配置可以由 `{c,d}` 形成多数派，两组没有共同节点。

**配置有交集，无法保证任意两组多数派都有交集。** 成员变更的推理需要检查后面这个更强的条件。

这里的“多数派”指普通的过半投票集合：三节点至少两票，四节点至少三票。只讨论投票节点，不把 learner 算进去。

## 判定要覆盖所有多数派

记旧配置为 C0、新配置为 C1，其最小多数派大小分别为 q0、q1：

```text
q0 = floor(|C0| / 2) + 1
q1 = floor(|C1| / 2) + 1

任意旧多数派与任意新多数派都相交
等价于
q0 + q1 > |C0 ∪ C1|
```

这个结论限定于非空、普通多数派配置。对于加权投票或自定义 quorum，应根据它们的集合规则重新判断。

充分性可以直接数人数。如果两个多数派没有交集，它们一共至少占 q0+q1 个不同节点。这些节点全部来自 C0 与 C1 的并集；当人数之和超过并集大小时，不相交就不可能发生。

必要性需要说明：当人数之和没有超过并集时，确实能构造出不相交的多数派。

将节点分成三部分：仅旧配置有的 a 个节点，仅新配置有的 b 个节点，以及共有的 k 个节点。旧多数派先取仅旧配置有的节点，不够时从共有部分补；新多数派也这样取。两边需要从共有部分补的数量分别为：

```text
d0 = max(0, q0-a)
d1 = max(0, q1-b)
```

若两边都需要补，q0+q1 ≤ a+b+k 就保证 d0+d1 ≤ k；若只有一边需要补，该边配置自身的大小也保证补票不超过 k。因此可以把共有节点分给两边，构造出两组互不相交的多数派。

| 变更 | q0+q1 | 并集大小 | 所有跨配置多数派是否相交 |
|---|---:|---:|---|
| `{a,b,c}` → `{a,b,c,d}` | 5 | 4 | 是 |
| `{a,b,c}` → `{b,c,d}` | 4 | 4 | 否，等于仍不够 |
| `{a,b,c,d}` → `{a,b,c,e}` | 6 | 5 | 是 |

第三行还说明，“替换一个位置”包含删除一名投票者、增加另一名投票者两项变化，不能笼统等同于单次增加或删除一个投票者。

## Joint 怎样连接两套配置

[Raft 扩展论文第6节](https://raft.github.io/raft.pdf)描述的 Joint Consensus，在过渡配置中要求分别满足旧配置和新配置的多数派，之后再转入新配置。

联合 quorum 因而包含一个旧多数派和一个新多数派。任意旧多数派都会与其中的旧多数派相交，任意新多数派也会与其中的新多数派相交。这给“旧 → 联合 → 新”两步切换提供了集合上的连接。

这里不能将联合配置理解为“合并节点后，凑够总人数的一半”。例如旧配置 `{a,b,c}`、新配置 `{d,e,f}`，合并后的四票 `{a,b,c,d}` 虽然超过六台的一半，却只取得新配置一票，不满足联合要求。

## 公式成立，协议还要满足什么

上面的判定只涉及两套给定配置。它没有说明节点何时采用配置、日志如何提交，以及不同 leader 提出的变更怎样衔接。

[OpenRaft 的一项公开变更](https://github.com/databendlabs/openraft/commit/c90c6b5311654f83a9095187923bc102420b36a8)据跨配置 quorum 相交条件选择是否省略 Joint。变更说明同时强调：leader 提议配置前，必须先提交自己任期的一条空日志。缺少这道屏障时，两任 leader 可能分别在同一个已提交父配置之后追加不同子配置，而两个子配置未必相交。

这解释了为什么不能只看人数公式修改协议。即使每个子配置都能与父配置衔接，也不能由此推出两个子配置互相衔接。集合判定和日志约束需要共同接受审查。

这个公开变更是理解实现的一份证据，本文不据此断言所有 Raft 库或所有 OpenRaft 版本都支持相同优化。应用应遵循所用版本提供的成员变更协议。

## 用穷举检查公式，用协议证据检查时序

下面的 Python 3 程序只使用标准库，在六节点全集上枚举非空配置，并把公式与多数派逐对检查比较。检查最小多数派已经足够：更大的多数派包含最小多数派。

```python
from itertools import combinations, product

configs = [frozenset(c) for n in range(1, 7)
           for c in combinations(range(6), n)]

def quorums(config):
    return [frozenset(q) for q in
            combinations(config, len(config) // 2 + 1)]

checked = 0
for old, new in product(configs, repeat=2):
    formula = (len(old) // 2 + len(new) // 2 + 2
               > len(old | new))
    exact = all(a & b for a, b in
                product(quorums(old), quorums(new)))
    assert formula == exact, (old, new)
    checked += 1
print(len(configs), checked)
```

这段程序的实际输出为 `63 3969`，所有断言通过。有限穷举有助于检查等号、取整和算例；前面的双向证明承担一般性结论。两者都没有运行 Raft 协议，无法据此判断切主、持久化或消息乱序中的安全性。

审查一次成员变更时，可以分别要求两份证据：配置层面说明哪些 quorum 必须相交，协议层面说明日志屏障与生效规则如何维持这种关系。人数算对之后，第二份证据仍然需要补齐。

## 出处

- Diego Ongaro、John Ousterhout：[In Search of an Understandable Consensus Algorithm，扩展版](https://raft.github.io/raft.pdf)，第6节。
- OpenRaft：[skip the joint step when quorums intersect](https://github.com/databendlabs/openraft/commit/c90c6b5311654f83a9095187923bc102420b36a8)，固定公开变更说明。本文未复制其源码或图表。
