---
title: "野心阶梯：2x 到 100x 各自卡在哪"
date: 2026-12-02
description: "「10x 往往比 10% 更容易」的成立条件，是你能建出对应检查。把原文那张 2x/5x/10x/100x 阶梯表写成可执行规则，跑八份计划：三份撑不住自己的门槛。另有一条边界——判断类工作买到的是产能，换不来那一个零。"
tldr: "四档各换一样东西：2x 换工具、5x 换流程、10x 换验证、100x 换决定。检查器跑八份计划，三份撑不住自己的门槛（自称 10x 无机器检查、100x 无决定与止损规则、判断类工作）。"
keywords: ["野心阶梯 2x 10x", "agent 验证 检查", "除以30 估算法", "回滚率 slop", "产品野心 止损规则"]
taxonomies:
  tags: ["AI Agent", "产品方法", "工程实践", "工程文化"]
extra:
  update_date: 2026-12-02
aliases:
  - "/blog/ambition-ladder-audit/"
---

野心阶梯这个词，来自 Addy Osmani 在 2026-12-02 发的一篇长帖《Your Ambition is your Agent's Bottleneck》。他的判断可以压成一句：**卡住你的通常是你和模型对「它能做到多少」的共同低估，而非模型本身的能力**。

模型学过人类的工作，所以它也继承人类对工期的记忆。「这个要三周」往往不是计算，是对过去几个 sprint 的回忆。于是两个人一起保守：你不敢问大的，它不敢答大的。

这篇做两件事：把那座 2x / 5x / 10x / 100x 的阶梯讲清楚，再把它写成可执行规则，跑几份计划看看会发生什么——其中三份撑不住自己的门槛。

## 引擎换了，布局没换

1900 年前后，美国工厂开始把蒸汽机换成电动机，生产率几乎没动。原因不在马达，在厂房：很多厂保留了为蒸汽机设计的布局——贯穿全厂的总轴、皮带、多层楼，只为让每台机器都靠近那根轴。

到 1920 年代，工厂按「一台机器一台马达」重建成单层、按工作流排布，收益才兑现。经济史学家 Paul David 在 1990 年的论文里用这个案例解释「计算机为什么也没出现在生产率统计里」。

原文补了一半解释是经济上的：换掉一座还能用的厂房不划算。所以老板们并不蠢，只是换布局的账当时算不过来。能抽出的操作性判断只有一句：**把新马达装进旧厂房，得到的是旧结果。** 换成今天的话——把 agent 塞进原来的排期，得到的是原来的排期打个折。

## 阶梯：每一档换的是不同东西

原文的阶梯是一张四行五列的表（图），下面按图转录：

| 倍数 | 实际在做 | 要换什么 | 瓶颈移到 | 该问的问题 |
|---|---|---|---|---|
| 2x | 同一件事做快点；agent 干你本来会干的活 | 你的工具（做法不变，审阅方式变了） | 打字 → 审阅 | 「我能委派什么？」 |
| 5x | 换个做法：几路并行，不等交接 | 你的流程 | 审阅 → 协调 | 「我在等什么？」 |
| 10x | 做不同的事：下十个功能而不是下三个；一个季度的路线图压到几周 | 你的验证 | 协调 → 检查 | 「如果构建只要十分之一成本，我们会造什么？」 |
| 100x | 问不同的问题：二十次实验而不是一次争论；你拿不准的产品；下一个产品 | 你的决定 | 检查 → 判断与品味 | 「如果尝试几乎免费，我们会试什么？」 |

这张表比任何一句总结都密。注意它换的四样东西是递进的：工具 → 流程 → 验证 → 决定。**每上一档，换的东西都更靠「你」这一端，而不是更靠模型。**

三个提醒：

**大多数人以为自己 10x，其实在 2x。** 这不是批评，2x 真实且必要。问题在因果：在 2x 却以为在 10x 的团队，永远不会去建 10x 需要的验证，最后得出结论「AI 只会产 slop」。

**可以跳级，不能跳检查。** 原文举了两个具体死法：跳到二十个实验却没有协调机制，会被协调问题吃掉；跳到 10x 却没有自动验证，会被评审问题吃掉。

**从你能检查的最难版本开始。** 这句话是后面那个检查器的出处——它把「难」定义成「能验证」，而不是「能做」。

## 把阶梯做成检查器

读者看完表仍要自己判断「我在第几级」——原文的阶梯表是描述性的，没有给出判定程序。我把它写成规则：输入计划声称的倍数，加四个是/否事实——有真原型吗、说得出要换哪一环吗、有机器检查吗、有决定规则与止损规则吗——输出这份计划**实际能撑到第几级**，以及第一个缺的检查。

非阶梯的声称（比如 20x、200x）按相邻档判，并在输出里标星。

```python
"""Which rung of the ambition ladder can this plan actually sustain?

The rungs, as the essay's own table puts them (2x / 5x / 10x / 100x):

  2x    same thing, faster      change your tools;      typing -> reviewing
  5x    things differently      change your process;    reviewing -> coordinating
  10x   different things        change your verification; coordinating -> checking
  100x  different questions     change your decisions;  checking -> judgment

  At 2x no new process or check is required; the tool and the way you
  review change.

Additional operational gates, synthesized from elsewhere in the essay rather
than from the ladder table:

  - a real prototype before anything (the funnel starts with ten real ones)
  - at 100x, a decision rule plus a kill rule (a metric with a threshold and
    a date; default-kill by a date)

Claims above 100x are capped to 100x and flagged as off-ladder.

No randomness, no clock: byte-identical output on every run.
"""

RUNGS = (2, 5, 10, 100)


def snap(claim):
    """Smallest ladder rung that can contain this claim, plus an off-ladder flag."""
    for r in RUNGS:
        if claim <= r:
            return r, claim not in RUNGS
    return RUNGS[-1], True          # beyond the top rung: capped, not snapped up


def bar_label(claim, bar):
    """Name the bar, and flag a claim that sits above the top rung."""
    if claim > RUNGS[-1]:
        return f"{bar}x^"
    return f"{bar}x"


def audit(plan):
    """Return (sustainable_rung, first_missing_check) for the bar rung."""
    bar, _ = snap(plan["claim_multiplier"])

    if not plan["prototype_is_real"]:
        return 2, "a real prototype (real code, not wireframes)"

    if bar >= 5 and not plan["bottleneck_named"]:
        return 2, "the step to change (which names the bottleneck)"

    if bar >= 10 and not plan["automated_check"]:
        return 5, "an automated check"

    if bar >= 100 and not (plan["decision_rule"] and plan["kill_rule"]):
        missing = []
        if not plan["decision_rule"]:
            missing.append("a decision rule (metric + threshold + date)")
        if not plan["kill_rule"]:
            missing.append("a kill rule (default kill by a date)")
        return 10, " and ".join(missing)

    return bar, None


PLANS = [
    ("A. 2x sprint, same plan", 2, True, False, False, False, False),
    ("B. calls itself 10x, no check", 10, True, True, False, False, False),
    ("C. 10x with a machine check", 10, True, True, True, False, False),
    ("D. 100x, no decision/kill rule", 100, True, True, True, False, False),
    ("E. 100x with decision + kill", 100, True, True, True, True, True),
    ("F. taste-bound design work, 10x", 10, True, True, False, True, False),
    ("G. calls itself 20x", 20, True, True, True, True, True),
    ("H. calls itself 200x", 200, True, True, True, True, True),
]

KEYS = ("name", "claim_multiplier", "prototype_is_real", "bottleneck_named",
        "automated_check", "decision_rule", "kill_rule")


def main():
    plans = [dict(zip(KEYS, row)) for row in PLANS]
    print(f"{'plan':32} {'claims':>8} {'bar':>5}  {'holds':>5}  "
          f"first missing check")
    print(f"{'-' * 32} {'-' * 8} {'-' * 5}  {'-' * 5}  {'-' * 34}")
    capped = 0
    for p in plans:
        claim = p["claim_multiplier"]
        bar, off_ladder = snap(claim)
        holds, missing = audit(p)
        if holds < bar:
            capped += 1
        claim_txt = f"{claim}x" + ("*" if off_ladder else "")
        flag = "" if holds == bar else "  <-- capped"
        print(f"{p['name']:32} {claim_txt:>8} {bar_label(claim, bar):>5}  "
              f"{str(holds) + 'x':>5}  {missing or '-'}{flag}")
    print()
    print(f"plans capped below their bar: {capped}/{len(plans)}")
    print("bar = the rung the claim is judged against; ^ = claim above 100x, so")
    print("the bar is capped to the top rung rather than snapped up to it;")
    print("* = claim is off-ladder, so it is judged by the neighbouring rung.")


if __name__ == "__main__":
    main()
```

```text
plan                               claims   bar  holds  first missing check
-------------------------------- -------- -----  -----  ----------------------------------
A. 2x sprint, same plan                2x    2x     2x  -
B. calls itself 10x, no check         10x   10x     5x  an automated check  <-- capped
C. 10x with a machine check           10x   10x    10x  -
D. 100x, no decision/kill rule       100x  100x    10x  a decision rule (metric + threshold + date) and a kill rule (default kill by a date)  <-- capped
E. 100x with decision + kill         100x  100x   100x  -
F. taste-bound design work, 10x       10x   10x     5x  an automated check  <-- capped
G. calls itself 20x                  20x*  100x   100x  -
H. calls itself 200x                200x* 100x^   100x  -

plans capped below their bar: 3/8
bar = the rung the claim is judged against; ^ = claim above 100x, so
the bar is capped to the top rung rather than snapped up to it;
* = claim is off-ladder, so it is judged by the neighbouring rung.
```

八份里三份被压回低一级。B 是原文点名的那个高频失败：**自称 10x，但没有任何机器检查**——产出翻十倍，审阅也跟着翻十倍，结果是一个更长的队列。D 更隐蔽：检查齐了，但没写「什么指标达标才算成」和「什么时候默认杀掉」，于是做出来的东西全堆在仓库里。

检查器的用处不是打分，是把「你缺哪一步」变成一句能立刻动手的话。

## 边界：判断类工作买到的是产能，不是那一个零

F 这一行是我特意加进去的。设计品味、文案语气、产品取舍这类判断，目前没有可靠的自动检查可建——机器能把这类工作做到 2x、5x 的产能部分，但拿不出「这样更好」的机器判据。

**它不是「能力上限」，是分工位置。** 按原文那张表，100x 要换的正是「你的决定」，瓶颈落在「判断与品味」；原文另说约束移到「决定什么值得发、杀掉不值得的」时，人仍然拥有这个判断。所以 100x 那一档本来就落在人身上，机器只是在为它腾时间。

这条给「10x 比 10% 更容易」这句话划了适用范围。顺带交代出处：那句话是 Alphabet 旗下 X（moonshot 工厂）的 Astro Teller 讲了多年的说法，Osmani 在文里引用并展开。它的成立条件，是你能为那一级建出检查；建不出来的部分，加零只会把成本推到下游。

## 除以 30：把估计变成三类清单

原文有个很便宜的练习：拿任何一个估计，除以 30（三个月变三天，三周变明天）。**不要承诺这个日期**，只问「要在那天做到，需要什么成立」，然后把答案写下来。写下来的东西通常分成三类：

- 因为「构建很慢」才存在的步骤（串行交接、为无法原型化的功能写的两轮设计文档）；
- 你还没有的检查（没有对真实沙箱的自动化测试、没有「可以发」的指标阈值）；
- 真正的外部约束（审批、合同、客户排期）。

只有第三类是硬约束。前两类都可以今天就动。原文举的例子是给企业客户加 SSO：项目排了一个季度，除以 30 后会发现开发不是瓶颈——真实约束是安全评审和客户 IT 管理员的协调，而这两件事今天就能开始。

配套的是「20 次实验，别争论 1 次」：当构建时间短于会议时间，就不要开会。没有足够流量做 20 个 A/B 时，用漏斗式的便宜测试——十个真原型、自用一天、每个跑五个用户测试、假门测试，最后才真 A/B。

## 四个野心：零加在哪

原文把「加零」拆成四个产品野心：清掉积压、二十次实验、建你不知道的东西、下一个产品。第二个在前面已经讲过，这里补另外三个。

第一个是**清掉积压**：问「一个月内把积压前五十项发出去需要什么」，而不是「下周做哪三个」。挡路的是五十次 code review、写得含糊的需求、互相冲突的要求、还有客户吞不下五十个变更——写代码反倒不是瓶颈。

第三个是**建你不知道的东西**。发现成本现在几乎为零：不用再靠类比和争论来决定做不做，先搭个像样的版本给人看，一周后就知道。原文在这里给了整篇最锋利的一句：**「代码便宜，承诺不便宜。」** 便宜的只是搭出来；每多一个功能，就多一份支持工单、多一份文档、多一批边界情况、多一块安全暴露面。所以实验性功能要事先写清指标和阈值、写清 kill date、默认到期就杀——原文说得很直接，把「杀」当成值得庆祝的事，因为如果杀掉一个功能是掉绩效，就没人会真去跑实验了。

第四个是**下一个产品、下一门生意**。1985 年 Intel 陷在存储芯片的价格战里，Andy Grove 问 Gordon Moore 一个后来成了管理学传说的问题：如果我们被开除，董事会换一个新 CEO，他会怎么办？Moore 立刻答：退出存储业务。这就是 100x 问的样子——「如果今天有个新团队进到你这个市场，他会做什么产品」，而不是给现在的产品再加一个功能。

## 三条要盯的信号

原文给每个约束配了一个信号，这部分比方法论更可执行：

- **回滚率**——验证的计量表，也是 slop 的计量表。先看它（这是通用信号，不属于某一档）。
- **从证据到决定的时间**——决定环节的计量表。
- **到期该杀的实际杀掉了多少**——止损环节的计量表。

配一条纪律：**只按你的检查能跟上的速度加零。** 如果加了一个零、回滚率在涨，就退回上一级，先把跳过的检查补上。

这条与另一篇讲得通。Anthropic 的 Claude Code 团队在评审里踩过同构的坑：agent 写、agent 审会互相喂，有个 CLI PR 一夜改了五十多轮。事后 `git blame` 显示，评审反复标记的行里约 59% 是第一轮就存在的旧代码。那篇讲的是 10x 断点之后该建什么，见 [代码评审：Anthropic 的七层关卡与收敛](/blog/anthropic-claude-code-review-layers/)。评估怎么从定性变可执行，见 [三层 AI 评估指标](/blog/three-layer-ai-evaluation-metrics/)。

## 出处

- 原文：[Your Ambition is your Agent's Bottleneck](https://x.com/addyosmani/status/2128026328871952420)，Addy Osmani，2026-12-02
- 阶梯表按原文图（`article7.png`）转录；该图是原帖自带的嵌入资产
- 引用的学术来源：[The Dynamo and the Computer](https://ideas.repec.org/a/aea/aecrev/v80y1990i2p355-61.html)，Paul A. David，*American Economic Review* 80(2): 355–361，1990 年 5 月（RePEc 题录核对）
- 「10x 比 10% 更容易」出自 Astro Teller（Alphabet 旗下 X，moonshot 工厂），Osmani 在原文中引用
- 原文提到的其他数据（Kohavi 的「亚马逊过半实验没推动指标」、Booking.com 的「同时跑上千个测试」、帝国大厦 13 个月）未经独立复核，本文只作转述
- 许可：X 长帖未声明许可，本文以要点归纳、图表转录与带署名短引为主，未成篇翻译

*原文：Addy Osmani, "Your Ambition is your Agent's Bottleneck"*
*[x.com/addyosmani/status/2128026328871952420](https://x.com/addyosmani/status/2128026328871952420)*
