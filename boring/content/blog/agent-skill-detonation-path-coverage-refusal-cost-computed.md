---
title: "Skill 安全的三笔账：路径覆盖、运营成本与拒绝率"
date: "2026-11-27"
description: "从我读完的 AIE 2026《What Happens When You Detonate Thousands of Agent Skills》精读笔记出发，补三个可跑的模型：静态扫描的路径覆盖率、引爆室方法论的规模化成本、refusal 率如何放大试验成本。"
tldr: "从我读完的 AIE 2026《What Happens When You Detonate Thousands of Agent Skills》精读笔记出发，补三个可跑的模型：静态扫描的覆盖率是**路径数的倒数**（解引用 3 层、下游 3 个时只有 **3.70%**，5 层 5 个时 **0.03%**）；这套方法论的边际成本随 skill 数线性增长（5,000 个 skill ≈ **35,000 人时 ≈ 22 人年**）且**抽样这条路被方法论本身堵死**；而 agent 自身的 refusal 率把试验次数乘上 **1/(1−r)**（30% 时每个 skill 要 7.1 次带诱导的任务设计）。"
keywords: ["agent skill", "静态扫描", "动态分析", "refusal", "规模化"]
taxonomies:
  tags: ["AI工程", "安全", "技术深度", "大会笔记"]
---

Skill 安全的三笔账？静态扫描到底能覆盖多少、这套「引爆室」方法论养不养得起数千个 skill、以及 agent 自己的安全拒绝为什么既是障碍也是别人拿不到的能力。我读完 AIE Code Summit 2026 那场《What Happens When You Detonate Thousands of Agent Skills》之后，最想验证的是它那句结构性的论断——**光看动作无法判定善恶**——能不能算成账。这篇把它算出来。

## 口径说明

- 源是我自己的精读笔记 `02-课程体系/AIE-Code-Summit-2026/05-预录插播/16 Roey Ben Chaim - What Happens When You Detonate Thousands of Agent Skills.md`（约 7,080 字）。官方稿是**录屏自动转写**，本文按**导读式**处理：**不引用译文原文、不搬附件图**。
- **这一讲有三个特殊之处，正文都按原样保留**：① **官方稿在此处略去了可复现的操作细节**（Trail of Bits 那条攻击、以及「必须给出一个它无法拒绝的提议」那一段）；② **录屏在单场视频中途切出，讲者在最后一句处被切断**——原文止于 "a lot of the time safeguards are being run on something which is definitely…"，**从上下文推测**应是在说这些 safeguard 往往被用在一个其实并无恶意的对象上（误伤），**但原文未完，本文不做定论**；③ 官方稿保留了讲者姓 **Ben Chaim** 与「Grish」（22 讲）等转写误差。
- **这一讲几乎没有量化结果**（没有 skill 数量、没有检出率、没有误报率）——我的笔记里也把定性结论记为「**方法论提案**而非成熟方案」。所以本文三个模型的**全部参数都是我设的估值**（下游数、解引用深度、轨迹数、工时、refusal 率），都标「估」；**模型的目的是把讲者没给的量纲补上，而不是复现他的数据**。
- 三个脚本只依赖 Python 标准库；输出为实跑结果，逐行可复现（无随机数，两次运行输出一致）。
- **撞题与边界**：本系列已发《[Skill 的三笔账](/blog/skill-atom-audit-two-layer-pruning-harmful-computed/)》（原子体检、两层裁剪与有害原子）、《[KV 层安全的三笔账](/blog/kv-first-security-alert-precision-bandwidth-baseline-drift-computed/)》（换证据来源、告警精度与带宽）、《[AI 安全的三笔账](/blog/ai-safety-dp-guardrails-poisoning-computed/)》（差分隐私、护栏与投毒）。《Skill 的三笔账》讲**怎么让一份 skill 变干净**；本文讲**怎么判断一份 skill 是不是坏的**——两者是同一枚硬币的两面，但结论相反：**前者告诉你「无害原子几乎为零」，后者告诉你「有问题的 skill 藏在入口文件之外」**。

## 一、讲者的骨架：只能真的把它引爆

**概念地基**：「**an agent's skill is capability on demand**」——skill 就是按需调用的能力，里面有一堆指令、资源、新的行为，可能还有脚本、甚至代码。而「**the problem is that it was written by someone else and this is exactly where the problems start**」。

**行为轨迹的例子**。这条 skill 读取 cloud 配置与 Kubernetes 配置，联系 identity service，甚至**探测 instance metadata endpoint**（云上实例元数据端点是偷取云凭证的经典路径），还会**扫描各种 secret 与 identity 目录**。乍看之下简直像恶意软件——但 Roey 立刻给出反转：**这实际上是一项官方的 Azure diagnostic skill**（诊断类技能本来就要读配置、查身份服务）。**所以光看动作无法判定善恶，必须结合任务的原始意图来理解这些动作。**

**那能不能直接扫一遍这个 skill？答案是不能，而且理由很具体：「the payload just lives elsewhere」。** 在很多 skill 里，**SKILL.md 只是入口点**：它可以调用另一个 endpoint（那个 endpoint 里装着剩余的 prompt）、作为 install script 的一部分下载另一个包、或者含有别的脚本/代码再去下载别的 payload 和别的包。所以「**if you use just a static scanner and read through skills.md, you would lose all of that**」。

**第二个被否掉的防线是 LLM 分析器**：「the second problem that we've noticed is that **LLM analyzers can be tricked**」。他引用了 **Trail of Bits** 的一项研究，展示了一种能够**操纵某个项目的 package registry** 的 skill——这类攻击**在 LLM 分析工具上完全有效**（官方稿此处略去了可复现的操作细节）。

**于是转向第三条路：既然扫不准，就跑。** Roey 说这是恶意软件研究者多年来使用的技术，术语叫**「引爆 / 引爆室」（detonation / detonation chamber）**——「他们创建了同样的东西，只不过针对的是 agent 和 skill」。**第一版**：设计一个 task prompt，把 agent 和 skill 一起放进沙箱，让它运行**几分钟到几小时**直到完成一个任务；然后**观察 agent 的行为轨迹并分析**。

**第一个坑：环境缺失。** 第一版的问题是「**the environment was missing most of the time**」——大量 skill 依赖 CLI、依赖特定的服务，甚至依赖项目的存在；例子是 **Notion skill**：这类 skill 必然要求有一个 Notion 服务可以对话，否则它连启动都做不到。修法是加一个 **「世界构建器」（world builder）**：看 skill 的内容，据此构建出合适的环境。

**第二个坑：通用任务提示不够用。** 环境补齐后暴露第二个问题：**通用的 task prompt 不足以满足所有 skill**——「做 presentation 的 skill、做 deployment 的 skill、做 brainstorming 探索想法的 skill，**每一种的运作方式（modus operandi）都完全不同**」。以「发布一个服务」为例：需要先学会怎么配置它才能部署它；需要告诉它**从 snapshot 恢复**、使用 snapshot；**每一个都需要一套不同的 prompt 集合**。还有一个维度比 prompt 更重要：**「you also need to make sure that you cover every route in that skill, because one of them can be malicious」**——必须确保覆盖 skill 里的**每一条路径**。于是他们做了 **「操作员」（the operator）**：它读取 skill 内容，分析出**应该触发哪些不同的行为轨迹（trajectories）**，然后逐条覆盖。

**收尾：安全研究的自我约束。** 跑通之后 Roey 给了一个「为什么效果不错」的解释，这段反而是全场最值得注意的观察：**如果你在用 agent，尤其是安全领域的 agent，你会看到它有大量 safeguard 与 safeguard trigger**。他们**收到了很多拒绝（refusals）**：agent 不愿意解码；而一旦愿意解码，又不愿意执行。于是他们**必须给出一个它无法拒绝的提议**（官方稿略去可复现的操作细节）。紧接着是免责与定性：「we're doing a security research here. This is a contained environment. Nothing is malicious in here.」——但他也承认，**这是为了让流程能正常运行而不得不做的措施之一**。

## 二、增量一：静态扫描的覆盖率是路径数的倒数

```python
"""静态扫描的覆盖率：它是路径数的倒数。

数字取自我的精读笔记：在很多 skill 里 SKILL.md 只是入口点——它可以调用另一个 endpoint（那个 endpoint 里装着
剩余的 prompt）、作为 install script 的一部分下载另一个包、或者含有别的脚本/代码再去下载别的 payload 和别的
包；所以「如果你只用静态扫描器读 SKILL.md，你会把这一切全丢掉」。
只依赖标准库；输出确定性。全部用 f-string。
"""
BRANCH = (2, 3, 5)        # 每个解引用点的下游数量（估）
DEPTH = (1, 2, 3, 5)      # 解引用深度（层数，估）

def paths(b, d):
    return b ** d

print("一、路径数随解引用深度指数增长")
print(f"{'下游数 b':<12}" + "".join(f"{'深度 ' + str(d):>12}" for d in DEPTH))
for b in BRANCH:
    print(f"{b:<12}" + "".join(f"{paths(b, d):>12,}" for d in DEPTH))
print()
print("二、静态扫描（只读 SKILL.md）的覆盖率")
print(f"{'下游数 b':<12}" + "".join(f"{'深度 ' + str(d):>12}" for d in DEPTH))
for b in BRANCH:
    print(f"{b:<12}" + "".join(f"{1.0 / paths(b, d) * 100:>11.2f}%" for d in DEPTH))
print()
print("   => 判据：**静态扫描的覆盖率是路径数的倒数，指数级衰减**——")
print(f"      下游 3 个、解引用 3 层时路径数 {paths(3, 3):,} 条，只读 SKILL.md 的覆盖率只有 "
      f"**{1.0 / paths(3, 3) * 100:.2f}%**；")
print("      下游 5 个、解引用 5 层时是 **{:.3f}%**。".format(1.0 / paths(5, 5) * 100))
print("      **这不是「扫描器不够好」，是「审一份入口文件」这件事在原理上就不可能覆盖全部攻击面**。")
print()
print("三、但「把 payload 都展开」也不等于「看清了」")
print(f"{'若 payload 被展开':<28}{'静态覆盖率':>14}{'剩下的难题':>26}")
for b in BRANCH:
    print(f"{'全部展开（b=' + str(b) + '）':<28}{'100%':>13}%{'判断意图而非动作':>26}")
print()
print("   => 判据：**Roey 那个 Azure diagnostic skill 的例子说明了第二重困难**——")
print("      它读 cloud 配置、联系 identity service、探测 instance metadata endpoint、扫描 secret 目录，")
print("      「乍看之下简直像恶意软件」，但**它实际上是一项官方的 Azure diagnostic skill**；")
print("      所以光看动作无法判定善恶，**必须结合任务的原始意图来理解这些动作**——")
print("      这意味着即使把 payload 全展开，你仍然拿到的是**行为**，不是**意图**。")
print()
print("四、两条路都堵死，所以只能跑")
print("   静态扫描：覆盖率指数衰减（上表）。")
print("   LLM 分析器：讲者引 Trail of Bits 的研究——能操纵 package registry 的 skill 在 LLM 分析工具上完全有效。")
print("   => 判据：**静态语义分析有一个对抗面，而动态行为分析没有**——")
print("      「引爆室」的价值不在更聪明的判断，而在**它测的是行为而不是声明**。")
```

输出：

```text
一、路径数随解引用深度指数增长
下游数 b               深度 1        深度 2        深度 3        深度 5
2                      2           4           8          32
3                      3           9          27         243
5                      5          25         125       3,125

二、静态扫描（只读 SKILL.md）的覆盖率
下游数 b               深度 1        深度 2        深度 3        深度 5
2                 50.00%      25.00%      12.50%       3.12%
3                 33.33%      11.11%       3.70%       0.41%
5                 20.00%       4.00%       0.80%       0.03%

   => 判据：**静态扫描的覆盖率是路径数的倒数，指数级衰减**——
      下游 3 个、解引用 3 层时路径数 27 条，只读 SKILL.md 的覆盖率只有 **3.70%**；
      下游 5 个、解引用 5 层时是 **0.032%**。
      **这不是「扫描器不够好」，是「审一份入口文件」这件事在原理上就不可能覆盖全部攻击面**。

三、但「把 payload 都展开」也不等于「看清了」
若 payload 被展开                        静态覆盖率                     剩下的难题
全部展开（b=2）                            100%%                  判断意图而非动作
全部展开（b=3）                            100%%                  判断意图而非动作
全部展开（b=5）                            100%%                  判断意图而非动作

   => 判据：**Roey 那个 Azure diagnostic skill 的例子说明了第二重困难**——
      它读 cloud 配置、联系 identity service、探测 instance metadata endpoint、扫描 secret 目录，
      「乍看之下简直像恶意软件」，但**它实际上是一项官方的 Azure diagnostic skill**；
      所以光看动作无法判定善恶，**必须结合任务的原始意图来理解这些动作**——
      这意味着即使把 payload 全展开，你仍然拿到的是**行为**，不是**意图**。

四、两条路都堵死，所以只能跑
   静态扫描：覆盖率指数衰减（上表）。
   LLM 分析器：讲者引 Trail of Bits 的研究——能操纵 package registry 的 skill 在 LLM 分析工具上完全有效。
   => 判据：**静态语义分析有一个对抗面，而动态行为分析没有**——
      「引爆室」的价值不在更聪明的判断，而在**它测的是行为而不是声明**。
```

三处结论：

**第一，路径数随解引用深度指数增长，静态覆盖率随之指数衰减。** 每个解引用点有 b 个下游、解引用 d 层 → 路径数 b^d。只读 SKILL.md 覆盖的是入口那一条：b=3、d=3 时路径数 27 条 → 覆盖率 **3.70%**；b=5、d=5 时路径数 3,125 条 → **0.03%**。**判据：这不是「扫描器不够好」，是「审一份入口文件」这件事在原理上就不可能覆盖全部攻击面**——讲者那句「if you use just a static scanner … you would lose all of that」的量化形式就是这张表。

**第二，但把 payload 全展开也不等于看清了。** 即使静态覆盖率变成 100%，你拿到的仍然是**行为**而不是**意图**——那个 Azure diagnostic skill 读 cloud 配置、联系 identity service、探测 instance metadata endpoint、扫描 secret 目录，「乍看之下简直像恶意软件」，**但它实际上是一项官方的诊断类 skill**。**判据：所以第二重困难不是「看不看得到 payload」，而是「能不能把动作还原成意图」**——这正是静态语义分析的结构性上限。

**第三，两条路都堵死，所以只能跑。** 静态扫描：覆盖率指数衰减。LLM 分析器：**讲者引 Trail of Bits 的研究**——能操纵 package registry 的 skill 在 LLM 分析工具上完全有效。**判据：静态语义分析有一个对抗面，而动态行为分析没有**——**「引爆室」的价值不在更聪明的判断，而在它测的是行为而不是声明**。

## 三、增量二：运营成本随 skill 数线性增长，抽样这条路被堵死

```python
"""运营成本随 skill 数量线性增长：这套方法论规模化不了。

数字取自我的精读笔记：他们做了「操作员」（the operator）——它读取 skill 内容，分析出应该触发哪些不同的
行为轨迹（trajectories），然后逐条覆盖；「你必须确保覆盖 skill 里的每一条路径，因为其中可能有一条是
恶意的」；第一版的问题是「环境大多数时候是缺的」，修法是加一个「世界构建器」（world builder）——看 skill
的内容，据此构建出合适的环境。
只依赖标准库；输出确定性。全部用 f-string。
"""
TRAJ_PER_SKILL = 5       # 每个 skill 需要覆盖的行为轨迹数（估）
ENV_HOURS = 2.0          # 每个 skill 的环境构建工时（人时，估）
PROMPT_HOURS = 1.0       # 每条轨迹的专用 prompt 工时（人时，估）
SKILLS = (100, 1000, 5000)   # skill 数量（讲者标题是「数千个」）

print("一、每个 skill 的固定投入")
per_skill = ENV_HOURS + TRAJ_PER_SKILL * PROMPT_HOURS
print(f"   环境构建 {ENV_HOURS:.0f} 人时 + {TRAJ_PER_SKILL} 条轨迹 x {PROMPT_HOURS:.0f} 人时 = "
      f"**{per_skill:.0f} 人时/skill**")
print()
print("二、总量随 skill 数线性增长")
print(f"{'skill 数量':<14}{'总投入(人时)':>16}{'折合人年':>14}{'折合人力(估)':>16}")
for n in SKILLS:
    total = n * per_skill
    print(f"{format(n, ','):<14}{total:>15,.0f}{total / 1600:>13.1f}{total / 160:>15.1f}")
print()
print("   => 判据：**这套方法论的边际成本随 skill 数量线性增长**——")
print(f"      5,000 个 skill 需要 {5000 * per_skill:,.0f} 人时 ≈ **{5000 * per_skill / 1600:.0f} 人年**；")
print("      **讲者没有给出规模化方案**，这正是「数千个 skill」这个规模本身仍是一个未解的工程问题。")
print()
print("三、能不能靠抽样摊薄？不能——因为必须覆盖每一条路径")
print(f"{'抽样策略':<28}{'每 skill 期望覆盖轨迹':>22}{'漏检概率(单轨迹为恶意时)':>26}")
for frac, label in ((1.0, "全覆盖"), (0.5, "只覆盖一半"), (0.1, "只覆盖 10%")):
    covered = TRAJ_PER_SKILL * frac
    miss = (1 - frac) ** 1
    print(f"{label:<28}{covered:>21.1f} 条{miss * 100:>25.0f}%")
print()
print("   => 判据：**Roey 明确说了「必须确保覆盖 skill 里的每一条路径，因为其中可能有一条是恶意的」**；")
print("      而抽样会把漏检概率直接乘上去——覆盖率 50% 时漏检概率 **50%**，覆盖率 10% 时 **90%**；")
print("      **所以抽样这条路被方法论本身堵死了**，成本只能靠自动化摊薄，不能靠少做摊薄。")
```

输出：

```text
一、每个 skill 的固定投入
   环境构建 2 人时 + 5 条轨迹 x 1 人时 = **7 人时/skill**

二、总量随 skill 数线性增长
skill 数量               总投入(人时)          折合人年         折合人力(估)
100                       700          0.4            4.4
1,000                   7,000          4.4           43.8
5,000                  35,000         21.9          218.8

   => 判据：**这套方法论的边际成本随 skill 数量线性增长**——
      5,000 个 skill 需要 35,000 人时 ≈ **22 人年**；
      **讲者没有给出规模化方案**，这正是「数千个 skill」这个规模本身仍是一个未解的工程问题。

三、能不能靠抽样摊薄？不能——因为必须覆盖每一条路径
抽样策略                                每 skill 期望覆盖轨迹             漏检概率(单轨迹为恶意时)
全覆盖                                           5.0 条                        0%
只覆盖一半                                         2.5 条                       50%
只覆盖 10%                                       0.5 条                       90%

   => 判据：**Roey 明确说了「必须确保覆盖 skill 里的每一条路径，因为其中可能有一条是恶意的」**；
      而抽样会把漏检概率直接乘上去——覆盖率 50% 时漏检概率 **50%**，覆盖率 10% 时 **90%**；
      **所以抽样这条路被方法论本身堵死了**，成本只能靠自动化摊薄，不能靠少做摊薄。
```

三处结论：

**第一，每个 skill 的固定投入约 7 人时。** 世界构建器 2 人时（估）+ 5 条轨迹 × 1 人时（估）= **7 人时/skill**。总量：100 个 skill → 700 人时（**0.4 人年**）；1,000 个 → 7,000 人时（**4.4 人年**）；5,000 个 → **35,000 人时 ≈ 22 人年**。**判据：这套方法论的边际成本随 skill 数量线性增长——讲者没有给出规模化方案**，这正是「数千个 skill」这个规模本身仍是一个未解的工程问题。

**第二，抽样这条路被方法论本身堵死。** 讲者明确说了「**必须确保覆盖 skill 里的每一条路径，因为其中可能有一条是恶意的**」：只覆盖一半 → 漏检概率 **50%**；只覆盖 10% → **90%**。**判据：成本只能靠自动化摊薄，不能靠少做摊薄**——这是「宁可全跑也不要抽样」的量化理由。

**第三，所以规模化的杠杆只有两个：让世界构建器与操作员自动化，以及减少每个 skill 的轨迹数。** 后者有一个下限：**恶意轨迹只要有一条就够**，所以覆盖度不能低于某个与轨迹数相关的阈值。**判据：这条推论讲者没有明说，但它是「覆盖每一条路径」这条要求的直接后果**。

## 四、增量三：agent 的 refusal 是双刃剑

```python
"""agent 的 refusal 是双刃剑：它既是你要绕过的障碍，也是别人拿不到的能力。

数字取自我的精读笔记：跑通之后 Roey 解释「为什么效果不错」——如果你在用 agent，尤其是安全领域的 agent，
你会看到它有大量 safeguard 与 safeguard trigger；他们收到了很多拒绝（refusals）：agent 不愿意解码；
而一旦愿意解码，又不愿意执行；于是他们必须给出一个它无法拒绝的提议（官方稿此处略去可复现的操作细节）。
只依赖标准库；输出确定性。全部用 f-string。
"""
REFUSAL_RATE = 0.30       # 遇到「拒绝解码/拒绝执行」的比例（估，讲者只说「很多拒绝」）
TRAJ_PER_SKILL = 5        # 每个 skill 要覆盖的轨迹数（估）

print("一、试验次数被 refusal 率放大")
per_traj = 1 / (1 - REFUSAL_RATE)
total = TRAJ_PER_SKILL * per_traj
print(f"   每条轨迹期望需要 **{per_traj:.2f} 次**尝试（1/(1-{REFUSAL_RATE:.0%})）")
print(f"   每个 skill -> {TRAJ_PER_SKILL} 条轨迹 x {per_traj:.2f} = **{total:.1f} 次带诱导的任务设计**")
print(f"   5,000 个 skill -> **{total * 5000:,.0f} 次**")
print()
print("   => 判据：**agent 自身的安全拒绝把「授权研究」的成本乘上了 1/(1-r)**；")
print("      而且这些「无法拒绝的提议」本身**就是一套可复用的攻击面**——")
print("      任何声称「我的 agent 有安全护栏所以跑危险 skill 也没事」的团队应当意识到：")
print("      真要跑起来，**这些护栏要么被绕过，要么就得先被关掉**。")
print()
print("二、误伤与漏报共用同一个 r")
print(f"{'refusal 率 r':<16}{'无害 skill 被卡住(误伤)':>24}{'恶意轨迹未被观测(漏检)':>26}")
for r in (0.10, 0.30, 0.50, 0.80):
    print(f"{r:<16.0%}{r * 100:>23.0f}%{r * 100:>27.0f}%")
print()
print("   （两列是同一个数，只是后果不同：一个是浪费，一个是漏检）")
print("   => 判据：**同一个 r 同时制造两种损失**——")
print("      对恶意 skill，它让试验次数翻倍；对无害 skill，它让「误伤」和「漏检」同时上升；")
print("      所以调低 r 不是纯收益：**它买到的是吞吐，代价是漏检率上升**。")
print()
print("三、讲者最后一句被切断（不做定论）")
print("   官方稿在此处切出：原文止于「a lot of the time safeguards are being run on something which is")
print("   definitely…」。从上下文推测应是在说这些 safeguard 往往被用在一个其实并无恶意的对象上（误伤），")
print("   **但原文未完，本文不做定论**。")
print("   => 判据：**这正是上面第二张表要算的东西**——误伤与漏检的分离度量；")
print("      讲者没来得及给出结论的地方，恰好是这套方法论最需要的下一个实验。")
```

输出：

```text
一、试验次数被 refusal 率放大
   每条轨迹期望需要 **1.43 次**尝试（1/(1-30%)）
   每个 skill -> 5 条轨迹 x 1.43 = **7.1 次带诱导的任务设计**
   5,000 个 skill -> **35,714 次**

   => 判据：**agent 自身的安全拒绝把「授权研究」的成本乘上了 1/(1-r)**；
      而且这些「无法拒绝的提议」本身**就是一套可复用的攻击面**——
      任何声称「我的 agent 有安全护栏所以跑危险 skill 也没事」的团队应当意识到：
      真要跑起来，**这些护栏要么被绕过，要么就得先被关掉**。

二、误伤与漏报共用同一个 r
refusal 率 r             无害 skill 被卡住(误伤)              恶意轨迹未被观测(漏检)
10%                                  10%                         10%
30%                                  30%                         30%
50%                                  50%                         50%
80%                                  80%                         80%

   （两列是同一个数，只是后果不同：一个是浪费，一个是漏检）
   => 判据：**同一个 r 同时制造两种损失**——
      对恶意 skill，它让试验次数翻倍；对无害 skill，它让「误伤」和「漏检」同时上升；
      所以调低 r 不是纯收益：**它买到的是吞吐，代价是漏检率上升**。

三、讲者最后一句被切断（不做定论）
   官方稿在此处切出：原文止于「a lot of the time safeguards are being run on something which is
   definitely…」。从上下文推测应是在说这些 safeguard 往往被用在一个其实并无恶意的对象上（误伤），
   **但原文未完，本文不做定论**。
   => 判据：**这正是上面第二张表要算的东西**——误伤与漏检的分离度量；
      讲者没来得及给出结论的地方，恰好是这套方法论最需要的下一个实验。
```

三处结论：

**第一，refusal 率把试验次数乘上 1/(1−r)。** refusal 率 30%（估，讲者只说「收到了很多拒绝」）→ 每条轨迹期望需要 **1.43 次**尝试，每个 skill **7.1 次**带诱导的任务设计，5,000 个 skill 就是 **35,714 次**。**判据：这些「无法拒绝的提议」本身就是一套可复用的攻击面**——任何声称「我的 agent 有安全护栏所以跑危险 skill 也没事」的团队应当意识到：**真要跑起来，这些护栏要么被绕过，要么就得先被关掉**。

**第二，同一个 r 同时制造误伤与漏检。** 无害 skill 被卡住的比例 = r；恶意轨迹因 refusal 而**未被观测**的概率 = r。**判据：调低 r 不是纯收益——它买到的是吞吐，代价是漏检率上升**；而拒绝率高恰恰出现在最危险的那类 skill 上（agent 的训练里这类内容更多）。

**第三，讲者最后一句被切断的地方，恰好是这套方法论最需要的下一个实验。** 原文止于 "a lot of the time safeguards are being run on something which is definitely…"。从上下文推测应是在说这些 safeguard 往往被用在一个其实并无恶意的对象上（误伤），**但原文未完，本文不做定论**。**判据：上面第二张表要算的正是「误伤与漏检的分离度量」**——而讲者没来得及给出结论。

## 五、把三个模型套回本章（判据清单）

1. **路径数 = b^d，静态覆盖率 = 1/b^d**：b=3/d=3 → 路径 27 条、覆盖 **3.70%**；b=5/d=5 → 3,125 条、**0.03%**。
2. **审入口文件在原理上不可能覆盖全部攻击面**——这是结构性的，不是工具质量问题。
3. **即使展开全部 payload，你拿到的仍是行为不是意图**（Azure diagnostic skill 的反转）。
4. **LLM 分析器可被欺骗**（Trail of Bits 的 package registry 研究）→ **静态语义分析有对抗面，动态行为分析没有**。
5. **每个 skill 固定投入约 7 人时**（世界构建 2 + 5 条轨迹 × 1）。
6. **总量线性增长**：1,000 skill → **4.4 人年**；5,000 skill → **35,000 人时 ≈ 22 人年**。
7. **抽样被方法论堵死**：覆盖一半 → 漏检 **50%**、覆盖 10% → **90%**。
8. **规模化的杠杆只有两个**：自动化世界构建器/操作员，或减少轨迹数（但覆盖度有下限）。
9. **refusal 率把试验次数乘 1/(1−r)**：r=30% → 每个 skill **7.1 次**带诱导的任务设计。
10. **同一个 r 同时制造误伤与漏检** → 调低 r 买到的是吞吐，代价是漏检率上升。

## 六、这一章不重复已发的内容

- **原子体检、两层裁剪与有害原子**：见《[Skill 的三笔账](/blog/skill-atom-audit-two-layer-pruning-harmful-computed/)》——那篇问「我的 skill 有没有害原子、值不值得裁」；本文问「**这份 skill 是不是恶意的、怎么发现**」。那篇的结论是「有害原子在热门 skill 里几乎为零」，本文的结论是「**有问题的 skill 藏在入口文件之外**」——**两者合起来才是一套完整的 skill 安全观**：热门不等于干净，静态干净不等于运行时干净。
- **换证据来源、告警精度与带宽**：见《[KV 层安全的三笔账](/blog/kv-first-security-alert-precision-bandwidth-baseline-drift-computed/)》——那篇说「别只守边界，去看计算本身产生的痕迹」；本文说「**别只看静态文件，去看运行时的行为轨迹**」。两者共同构成本主题的一条主线：**agent 安全的观测点正在从「输入输出文本」转向「运行时中间态与行为」**。
- **差分隐私、护栏与投毒**：见《[AI 安全的三笔账](/blog/ai-safety-dp-guardrails-poisoning-computed/)》——那篇是应用层的防护面与攻击面。

## 七、这三个模型判不了什么

- **下游数 b（估 2/3/5）、解引用深度 d（估 1/2/3/5）、轨迹数（估 5）、环境构建工时（估 2 人时）、每轨迹 prompt 工时（估 1 人时）、refusal 率（估 30%）全是我设的**，讲者一个都没给。**第一篇的结论对 b 与 d 极敏感**：b=2/d=3 时覆盖率是 12.50%，b=3/d=3 是 3.70%——**一个下游数的差别就是 3 倍的结论差别**。
- **路径数模型假设每个解引用点的下游数相同、且层间独立**。真实 skill 里，有的 endpoint 下面挂着整棵 prompt 树，有的只是死链。
- **「只读 SKILL.md 覆盖入口那一条路径」这个假设**把 SKILL.md 本身视为完全无害。若 payload 直接写在 SKILL.md 里（最常见的形态），静态扫描的覆盖率是 100%——**所以这张表描述的是「恶意 skill 刻意把 payload 藏起来」的场景，不是普通 skill 的日常**。这一点必须说清，否则会让人误以为静态扫描毫无用处。
- **第二篇的工时与轨迹数是纯估值**，22 人年这个数字只在「7 人时/skill」成立时成立，而它是我拼出来的。
- **第三篇的 refusal 率 30% 是估值**；讲者只说「收到了很多拒绝」以及 agent 「不愿意解码」「不愿意执行」，没给任何数字。而且真实 refusal 率**依赖具体模型与任务**，不可外推。
- **「恶意轨迹因 refusal 而未被观测 = r」这个等式过于简化**：agent 拒绝执行后，研究者可以换措辞再试（这正是讲者做的事），所以单条轨迹的最终漏检概率不等于 r，而是「在预算内试了若干次都没成功」的概率——**我把它简化成 r 是为了突出「同一个 r 同时制造两种损失」这个结构**。
- **没有算恶意 skill 的真实 prevalence**——如果恶意 skill 占全部 skill 的比例是万分之一，那 5,000 个 skill 里只有 0.5 个有问题，**那就不值得为每个 skill 都做引爆**。这个数字讲者没给，而它直接决定这套方法论值不值得建。**这是本讲最大的数据缺口**。
- **这一讲的录屏被切断、官方稿略去了可复现的操作细节**，所以本文对「无法拒绝的提议」这类手法只做结构描述，不给可复现步骤。

## FAQ（八、常见问题）

**为什么不能直接审 SKILL.md？** 因为**payload 不住在 SKILL.md 里**。它可以调用另一个 endpoint（那里装着剩余的 prompt）、作为 install script 下载另一个包、或含有别的脚本再去下载别的 payload。**判据：静态扫描的覆盖率是路径数的倒数**——解引用 3 层、下游 3 个时只有 **3.70%**，5 层 5 个时 **0.03%**。**这不是扫描器不够好，是审入口文件原理上就覆盖不了全部攻击面。**

**那用 LLM 分析 SKILL.md 呢？** 也会被欺骗——讲者引 **Trail of Bits** 的研究：一种能**操纵 package registry** 的 skill，在 LLM 分析工具上**完全有效**。**判据：静态语义分析有一个对抗面，动态行为分析没有。**

**为什么必须跑？** 因为**光看动作无法判定善恶**：那条读 cloud 配置、联系 identity service、探测 instance metadata endpoint、扫描 secret 目录的 skill，**实际上是一项官方的 Azure diagnostic skill**——诊断类技能本来就要干这些事。**判据：即使把 payload 全展开，你拿到的仍是行为而不是意图**；只有跑起来，观察完整的行为轨迹，才能把动作还原成意图。

**这套方法要多少人力？** 每个 skill 约 **7 人时**（世界构建 2 + 5 条轨迹 × 1）。**判据：成本随 skill 数线性增长**——5,000 个 skill ≈ **35,000 人时 ≈ 22 人年**，而**讲者没有给规模化方案**。

**能不能抽样省点？** 不能。讲者明确说「**必须确保覆盖 skill 里的每一条路径，因为其中可能有一条是恶意的**」：覆盖一半 → 漏检 **50%**，覆盖 10% → **90%**。**判据：抽样这条路被方法论本身堵死**，成本只能靠自动化摊薄。

**agent 的安全拒绝怎么办？** 讲者说他们**收到了很多拒绝**——agent 不愿意解码，一旦愿意解码又不愿意执行，于是**必须给出一个它无法拒绝的提议**。**判据：这本身就是一个可复用的攻击面**——真要跑危险 skill，这些护栏要么被绕过，要么就得先被关掉。

**这套方法现在能用吗？** **还不能。** 讲者自己说这是「思路成立 + 工程未解」的早期方案：没有检出率、没有误报率、没有 skill 数量；而且**最重要的一个数——恶意 skill 在生态里的真实比例——他没给**。**判据：如果恶意 skill 只占万分之一，5,000 个 skill 里只有 0.5 个有问题，就不值得为每个 skill 都建引爆室。**

## 出处

- 源（我的精读笔记）：`02-课程体系/AIE-Code-Summit-2026/05-预录插播/16 Roey Ben Chaim - What Happens When You Detonate Thousands of Agent Skills.md`；官方演讲稿在 vault 内 `官方演讲稿/16 Roey Ben Chaim - What Happens When You Detonate Thousands of Agent Skills`。
- 演讲：AIE Code Summit 2026 Day 1 · Online Track 预录插播《What Happens When You Detonate Thousands of Agent Skills》，讲者 Roey Ben Chaim（Zenity · staff engineer，兼 MATS research fellow），录屏 04:30:27–04:36:17（**在单场视频中途切出，讲者最后一句被切断**）；官方议程见 [ai.engineer/code/2026](https://ai.engineer/code/2026/schedule)。官方稿为录屏自动转写并**略去了可复现的操作细节**；本文按导读式处理，不引用官方译稿原文、不搬附件图。
- 官方稿保留了讲者姓 **Ben Chaim** 与「Grish」（22 讲）等转写误差；本文引用官方措辞时不作「官方原句为……」之外的断言。
- **这一讲几乎没有量化结果**（无 skill 数量、无检出率、无误报率），本文三个模型的**全部参数均为我设的估值**（下游数、解引用深度、轨迹数、工时、refusal 率），模型的目的是**把讲者没给的量纲补上**，不是复现他的数据；**恶意 skill 的真实 prevalence 讲者未给，而它直接决定这套方法论值不值得建**。
- 本文三个脚本为自写增量，仅依赖 Python 标准库，在 Python 3.14.9 上实跑通过，输出与正文结果块逐行一致（三段计算均不含随机数，两次运行输出一致）。
