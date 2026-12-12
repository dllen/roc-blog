---
title: "编排器的四个层：RPC 树与邮箱队列的代价"
date: 2026-12-03
description: "把 Claude Code、Codex 这类互不知情的 harness 拼成团队，难点不在提示词，在四层系统工程。用计数器模型把两种消息模型的账算清：两次跨 worker 提问让 RPC 的协调者多背 8 条消息，邮箱一条不多背，但编排层多出 6 次路由/排队/唤醒操作。"
tldr: "邮箱模型没有让成本消失，只是把每次运行的负担从协调者的上下文挪到编排层。另：只加 Outbox 不加 Dispatch ID，陈旧写入会覆盖新输出；而「邮箱能扛崩溃」只对消息成立（原文只把 Orca 的 SQLite 关联到 durability），worker 已完成的工作要不要重做是另一件事。"
keywords: ["多 agent 编排 通信模型", "RPC 执行树 邮箱队列", "事务性 Outbox 重复派发", "多 agent 容错", "上下文交接 增量同步"]
taxonomies:
  tags: ["AI Agent", "架构设计", "分布式", "工程实践"]
extra:
  update_date: 2026-12-03
aliases:
  - "/blog/multi-agent-orchestrator-models/"
---

编排器的四个层，来自 Erwin 的长帖《How to Build a Multi-Agent Orchestrator from Scratch》。他给的顺序是固定的：**能力注入 → 互相通信 → 状态与容错 → 上下文交接**。

讲这四层之前得先分清一件事，混淆它会让后面全错：**编排工具和 agent harness 不是一回事。**

Claude Code、Codex 是原生 harness——模型针对那套循环和工具格式后训练过。OpenCode、DeepSeek Harness 能让多个模型共用一个 harness，但仍然是一个进程、一套工具。T3 Code、Orca 这类工具在更高一层，包住互不知情的 harness，把它们拼成团队。作者的一句话概括：**编排工具存在的理由，是解决跨 harness 协作。**

这篇把四层讲清楚，再用一个计数器模型把其中两处的账算清：消息模型的成本到底由谁承担，以及「加了 Outbox 为什么不等于安全」。

## 一、能力注入：MCP 还是 CLI + Skill

编排器的第一件工作不是调度，是让模型知道两件事：「你跑在我的宿主里」「你能召唤别的 agent」。

两种做法。**MCP** 把 `delegate_task` 注册成标准工具，JSON schema 直接进模型 API 的 tools 参数。**CLI + Skill** 让系统提示指向一份 Skill 手册，模型需要协作时读手册、在终端跑编排器的命令行。

四项权衡：

| 维度 | MCP | CLI + Skill |
|---|---|---|
| 调用可靠性 | 高（原生 tool-calling + 约束解码） | 中（模型手拼 shell 字符串） |
| 工作流组合 | 弱（每次调用都是隔离往返） | 强（一次 Bash 能串管道、`jq` 解析、`for` 扇出） |
| 集成成本 | 中（部分 agent 要装插件） | 极低（能开终端就能加入） |
| 上下文开销 | 高（预载全部工具 schema） | 低（按需加载） |

上下文开销这项容易被低估：MCP 的 schema 是常驻的，哪怕这一轮根本不调度，token 也照付。

## 二、通信：RPC 树 vs 邮箱队列

这是两种做法真正分岔的地方。

**RPC 执行树**像异步函数调用：协调者调委派工具、拿到线程句柄、继续干别的，等 worker 返回。简单，编排器几乎不用管中间状态。

**邮箱队列**借自 Actor 模型：每个活跃 agent 是持久实体，有自己的收件地址。

分歧出现在协作变复杂的时候。假设一个后端 worker 写到一半，缺一个 API 字段名——

- RPC 这条路：模型是请求/响应式的，worker 只能把问题当「部分结果」交回协调者，协调者再去问知道答案的队友，把答案转回来，再恢复原任务。每次往返都过协调者。
- 邮箱这条路：worker 直接给队友发消息，然后**原地挂起**；编排器截获、检查收件人状态（在跑工具就排队到该轮结束），回复到了再把挂起的 worker 唤醒。

作者点出 RPC 的两个后果：协调者变成消息中继、主线程上下文被撑大；worker 之间无法直接对话，整个团队的天花板被一个瓶颈卡住。

## 三、算账：协调者少背的，编排层要背

上面那段是定性描述。我把它写成计数器模型：同一个计划（三个 worker、两次跨 worker 提问），两种模型各跑一遍，再看崩溃时会发生什么。

**先说清楚这是哪种证据**：这是计数器模型，不是真实系统测量。每个数字都由写明的假设直接推出，作用是**把账算清**——成本由谁承担、随什么增长；它不测延迟、不测真实 token 花费。

假设四条。一次 RPC 提问 = 协调者 4 次往返（交部分结果、转问题、回答案、恢复任务）；一次邮箱提问 = 0 次协调者往返、2 条直连消息、3 次编排层操作（路由、排队、唤醒）。另外两条：崩溃会毁掉 RPC 的线程句柄；**一次性的实现成本（把路由/排队/唤醒写成代码）不在本模型里计数**。

```python
"""What each message model charges, and to whom.

Counted: the coordinator's load, and the orchestration layer's per-question
work. Not counted: the one-time engineering of building routing/queueing/
wake-up -- a different quantity.

Counter model: every number follows from the assumptions below, so it
clarifies the accounting rather than measuring a real system.
No clocks, no randomness; output is byte-identical on every run.

Assumptions
  - one RPC question costs the coordinator 4 round-trips (surface partial
    result, forward question, return answer, resume)
  - one mailbox question costs 0 coordinator round-trips, 2 direct messages,
    and 3 orchestration-layer operations (route, queue, wake)
  - a crash loses the RPC thread handle; the worker's units must be redone
  - the mailbox's message survives a crash (the essay ties durability to a
    store such as SQLite); whether the worker's finished units survive is a
    SEPARATE question the essay never discusses, so it is modelled as an
    explicit switch: work_checkpoint
"""

UNITS = 4          # work a worker had finished before it crashed


class Tally:
    def __init__(self):
        self.coord_msgs = 0
        self.coord_lines = 0
        self.orch_ops = 0
        self.direct = 0
        self.redo = 0

    def relay(self, lines=3):
        """A round-trip that the coordinator has to carry."""
        self.coord_msgs += 1
        self.coord_lines += lines

    def orchestrate(self, n=1):
        """Per-question work the orchestration layer does."""
        self.orch_ops += n


def run(model, peer_questions, crash=None, work_checkpoint=False):
    """model in {'rpc', 'mailbox'}; crash in {None, 'worker'}."""
    t = Tally()

    for _ in range(3):                 # three spawns, both models pay
        t.relay(2)

    for _ in range(peer_questions):
        if model == "rpc":
            for _ in range(4):         # partial, question, answer, resume
                t.relay(3)
        else:
            t.direct += 2              # asker -> inbox, reply -> inbox
            t.orchestrate(3)           # route, queue, wake

    if crash == "worker":
        if model == "rpc":
            t.relay(2)                 # handle gone: re-dispatch
            t.orchestrate(1)
            t.redo = UNITS
        else:
            t.orchestrate(2)           # detect, resume the suspended task
            # the message survives; finished-work survival needs a
            # checkpoint, which the essay does not describe
            t.redo = 0 if work_checkpoint else UNITS

    return t


def dispatch(use_fencing):
    """Coordinator times worker A out and reassigns to B; an outbox retry is
    the other way to end up with two dispatches. Both are modelled here."""
    steps = [("dispatch#1 -> A", "running"),
             ("dispatch#2 -> B (reassign or outbox retry)", "running"),
             ("B writes fresh output", "done")]
    if use_fencing:
        steps.append(("A's late report dropped (expired dispatch id)", "fenced"))
        owner = "B"
    else:
        steps.append(("A writes stale output over B's", "stale wins"))
        owner = "A"
    return owner, steps


def main():
    print(f"{'scenario':52} {'coord':>5} {'lines':>6} {'orch':>5} "
          f"{'direct':>7} {'redo':>5}")
    print(f"{'-' * 52} {'-' * 5} {'-' * 6} {'-' * 5} {'-' * 7} {'-' * 5}")

    rows = [
        ("0 questions", run("rpc", 0), "rpc"),
        ("0 questions", run("mailbox", 0), "mailbox"),
        ("2 questions", run("rpc", 2), "rpc"),
        ("2 questions", run("mailbox", 2), "mailbox"),
        ("2 questions + crash, messages only", run("mailbox", 2, "worker"), "mailbox"),
        ("2 questions + crash, + work checkpoint",
         run("mailbox", 2, "worker", work_checkpoint=True), "mailbox"),
        ("2 questions + crash", run("rpc", 2, "worker"), "rpc"),
    ]
    for label, t, model in rows:
        print(f"{label + ' [' + model + ']':52} {t.coord_msgs:5d} "
              f"{t.coord_lines:6d} {t.orch_ops:5d} {t.direct:7d} {t.redo:5d}")

    print()
    rpc0, rpc2 = run("rpc", 0), run("rpc", 2)
    mb0, mb2 = run("mailbox", 0), run("mailbox", 2)
    print(f"2 questions: coordinator +{rpc2.coord_msgs - rpc0.coord_msgs} "
          f"messages (+{rpc2.coord_lines - rpc0.coord_lines} lines) under RPC, "
          f"+{mb2.coord_msgs - mb0.coord_msgs} under mailbox;")
    print(f"             orchestration ops +{rpc2.orch_ops - rpc0.orch_ops} "
          f"under RPC, +{mb2.orch_ops - mb0.orch_ops} under mailbox.")

    print()
    for fencing in (False, True):
        owner, steps = dispatch(fencing)
        print(f"{'with fencing' if fencing else 'no fencing  '}: "
              f"final output owner = {owner}")
        for step, state in steps:
            print(f"    - {step}  [{state}]")


if __name__ == "__main__":
    main()
```

```text
scenario                                             coord  lines  orch  direct  redo
---------------------------------------------------- ----- ------ ----- ------- -----
0 questions [rpc]                                        3      6     0       0     0
0 questions [mailbox]                                    3      6     0       0     0
2 questions [rpc]                                       11     30     0       0     0
2 questions [mailbox]                                    3      6     6       4     0
2 questions + crash, messages only [mailbox]             3      6     8       4     4
2 questions + crash, + work checkpoint [mailbox]         3      6     8       4     0
2 questions + crash [rpc]                               12     32     1       0     4

2 questions: coordinator +8 messages (+24 lines) under RPC, +0 under mailbox;
             orchestration ops +0 under RPC, +6 under mailbox.

no fencing  : final output owner = A
    - dispatch#1 -> A  [running]
    - dispatch#2 -> B (reassign or outbox retry)  [running]
    - B writes fresh output  [done]
    - A writes stale output over B's  [stale wins]
with fencing: final output owner = B
    - dispatch#1 -> A  [running]
    - dispatch#2 -> B (reassign or outbox retry)  [running]
    - B writes fresh output  [done]
    - A's late report dropped (expired dispatch id)  [fenced]
```

两次提问，RPC 的协调者多背 **8 条消息、24 行上下文**；邮箱模型下协调者一条不多背。

**但邮箱不是免费的**：同两行里，编排层从 0 涨到 **6 次操作**（每次提问 3 次：路由、排队、唤醒）。

这里要分清两个量。**运行期编排操作**是本模型计数的那一项，每问 3 次，随提问数增长；**一次性实现成本**是把路由、排队、挂起、唤醒写成可靠代码的工作量，本模型不计，只能定性说它不小。原文那句「工程重量更大」指的是后者——**不要拿前者的计数去证明后者，那是两个东西。**

**所以这张表能说的是**：按这四条假设，两边都随提问数线性增长，但记在不同账上——RPC 记在每次运行的上下文预算里（协调者 +8 条消息），邮箱记在编排层的运行期操作上（+6 次），外加一笔本模型没计入的一次性工程。

### 崩溃那一列：保住消息，不等于保住工作

原文列的三种邮箱实现：Claude Code 用本地 JSON、Orca 用 SQLite、Codex Multi-Agent V2 用进程内队列。按存储介质推断，前两种能跨进程崩溃留下消息——原文只把 Orca 的 SQLite 明确关联到 durability（持久化与依赖触发），并未对 Claude Code 的本地 JSON 说崩溃语义，也没说它保存任务状态。

**但「消息活着」不等于「worker 已做完的工作还活着」。** 后者取决于有没有单独的工作检查点，而这一点原文从未讨论——它说的「把挂起的 worker 原地唤醒」讲的是等队友回复，不是进程崩溃恢复。

所以模型把它做成一个显式开关：只有消息存活时重做 4 个单位；额外假设存在工作检查点时重做 0。**这个 0 是我的假设，不是原文的结论**，表里那一行写的是「+ work checkpoint」而不是「durable」。

容易混的是这两个词的差别。原文的「wakes the suspended worker right where it left off」讲的是**等队友回复时的挂起与唤醒**，不是进程崩溃后的恢复；「durability」说的是存下来的东西不会因为重启消失。把它读成崩溃后原地醒来，就等于替原文加了一句它没说的话。

## 四、算账：只加 Outbox，陈旧写入会赢

容错这块原文给了两个模式，保护失败生命周期的两端。

派发前是**事务性 Outbox**：状态更新与待派发命令在同一事务里提交，后台循环扫描执行。否则「DB 已标记 running、进程还没起来」时崩溃，重启就留下僵尸任务。

派发后是**Task / Dispatch 拆分**：worker A 卡住，协调者超时改派给 B；几分钟后 A 从死亡中醒来，覆盖掉 B 的新输出。每次改派发一个新 Dispatch ID，过期 ID 的回执直接丢弃。

上面输出的下半段把两种触发合成了一条时序：派发 A → 派发 B → B 写完新输出 → A 迟到写旧输出。**注意这是把原文的两处机制（超时改派、Outbox 重试）合在一起演示**：原文的陈旧写入例子是超时改派，而「Outbox 重试会产生重复派发」是它另一句判断。两者都会造成两个派发同时在飞，所以合并演示是合理的，但不是原文的单一时序。

结论不变：不加 fencing，最终输出属于 A（陈旧那份）；加了 Dispatch ID，A 的回执因过期被丢弃，最终属于 B。**「上了 Outbox 就安全」是误解：它保证不漏派，但会放大重复派，而重复派正是陈旧写入的入口。**

## 五、上下文交接：双层线程 + 增量同步

在一个会话里混用 Codex（1–3 轮）→ Claude Code（4–5 轮）→ 回 Codex（第 6 轮）。朴素做法是重开 Codex 会话、重放 1–5 轮，两个代价：prompt cache 全失效（多付一次全价），以及之前用工具读过的文件内容全丢（要重读代码库）。

T3 Code 拆两层：**AppThread** 记录完整对话（1–6 轮），**ProviderThread** 记录每个底层 harness 的原生 session ID 与「已同步到第几轮」的游标。回切 Codex 时查表发现只缺 4、5 两轮，复用原 session 补增量即可。

原文附了一条注意：留意 prompt cache 的 TTL（通常几分钟到一小时）。我再补一条它没说的：这个「只补增量」成立的前提是**那家 provider 的原生 session 还活着**——session 过期或被回收，增量同步退化成重放，而且丢的不只是缓存，还有工具调用读过的文件内容。

## 它不解决什么

- 原文自述第二篇才讲：怎么在低层驱动 harness、多 agent 并行时怎么避免冲突、怎么管各自权限。本篇不覆盖这三件。
- 邮箱模型的工程量是真的：路由、排队、挂起、唤醒、持久化，每一项都要实现与测试。我的模型把运行期那部分压成「每次提问 3 次操作」，**真实实现成本远不止此**，这个计数只让它从 0 变成非 0，不能当工期估算。
- 本文的「算账」都是计数器模型：验的是「谁背多少、随什么增长」，**不验延迟、不验真实 token 花费、不验并发下的竞态**。

多 agent 的团队分工怎么设计，见 [多 Agent 团队的系统提示词](/blog/multi-agent-team-system-prompts/)。单个 agent 的执行层怎么拆，见 [Super Agent 架构设计](/blog/super-agent-architecture-design/)。

## 出处

- 原文：[How to Build a Multi-Agent Orchestrator from Scratch](https://x.com/erwinwu000/status/2127418399672463751)，Erwin，2026-11-30
- 文中提到的实现：T3 Code（RPC 树、事务性 Outbox、双层线程）、Orca（邮箱 + SQLite 持久化、Dispatch ID）、Claude Code Agent Teams（本地 JSON 收件箱）、Codex Multi-Agent V2（进程内队列）
- 许可：X 长帖未声明许可，本文为要点归纳与带署名短引，未成篇翻译

*原文：Erwin, "How to Build a Multi-Agent Orchestrator from Scratch"*
*[x.com/erwinwu000/status/2127418399672463751](https://x.com/erwinwu000/status/2127418399672463751)*
