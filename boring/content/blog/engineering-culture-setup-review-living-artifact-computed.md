---
title: "工程文化的三笔账：setup、review 与公开追问"
date: "2026-11-27"
description: "从我读完的 AIE 2026《How to build an agent that builds the culture》精读笔记出发，补三个可跑的模型：统一 baseline 的组织级账、agent 接管产出后 review 负载怎么变、公开追问的机制账。"
tldr: "从我读完的 AIE 2026《How to build an agent that builds the culture》精读笔记出发，补三个可跑的模型：全公司共用一个 baseline 把 setup 成本从**个人资产变成组织资产**（一次改进的受益面差 800 倍）；**75% 的代码由 agent 写，却吃掉 78.3% 的 review 时间**（living artifact 能把它压回 64.3%、省下 9 人/月）；以及公开追问把根因找对的概率从 **70% 提到 94%**，同时把报告人留在回路里。"
keywords: ["工程文化", "living artifact", "setup 成本", "review 负载", "公开协作"]
taxonomies:
  tags: ["AI工程", "工程管理", "技术深度", "大会笔记"]
---

工程文化的三笔账？全公司共用一个工具到底省了什么、75% 的代码由 agent 写之后瓶颈搬到了哪、以及「公开」为什么不是喊口号。我读完 AIE Code Summit 2026 那场《How to build an agent that builds the culture》之后，最想验证的是它那个转折——**问题从「怎么造 agent」变成「怎么围绕 agent 重建工程文化」**——能不能算成账。这篇把它算出来。

## 口径说明

- 源是我自己的精读笔记 `02-课程体系/AIE-Code-Summit-2026/01-软件工厂与反Slop/Zach Bruggeman - How to build an agent that builds the culture.md`（约 10,700 字，已按大会官方 Day 1 中英对照演讲稿校订）。官方稿是**中英对照全文**，本文按**导读式**处理：**不引用译文原文、不搬附件图**。
- **官方稿的修正（我的笔记里有逐条记录）**：① 人名 **Franel → Frangel**（官方英文与中文均作 "Daniel and Frangel"）；② 产品名 **Review Buddy → ReviewBuddy**（官方正文连写；需要说明的是**官方稿自身的「官方概要」与「官方段落大纲」写作分开的 "Review Buddy"，同一份官方材料内部两种写法并存**，正文统一采用官方英文正文的连写形式）；③ **「对 lone wolf operator（独狼操作者）的过度崇拜」是自行补全**——官方英文此处转写残缺（"how much reverence operator"），官方中文作「人们对操作者的敬畏之情如此浓厚」，**没有 lone wolf / 独狼的说法**，已按官方口径改写；④ **「verification agent 在浏览器里点按应用」不准确**——官方原文只写 "or even a video recording of the clicking through the app in the browser to prove its work holds up"，并未说录屏出自 verification agent；⑤ telemetry library 的括注应为 **telemetry library（OTEL）**（官方英文作 "The OTEL library calls fetch, but it never reads or cancels the response body"）；⑥ patch 的具体做法官方是「**更新 exporter 以显式取消响应体**」；⑦ 组织规模是「**数百到上千人的组织**」（官方 "multi-hundred or multi-thousand person organization"），不是「上千人」；⑧ 金句 "Not all iterations have been perfect" 在官方稿里转写残缺为 "Not L iterations have been perfect…"。
- **官方补充出的要点**：Inspect 早已能访问 Datadog，但**自身刚开始 instrumentation，且主要由前端产品工程师构建，tracing 对他们而言是陌生概念**——这次正好拿它试了刀；官方把当时的信任状态说得更彻底：**Zach、Dylan、Andrew、Inspect 四方互不信任**，"nobody here is really trusting anybody"；ReviewBuddy 的起点与 Inspect 自身同源——**Daniel 和 Frangel 像 Inspect 当年作为 side project 诞生那样自建，无需请示**；Inspect 的自增强循环——**用户以设计者没预料到的方式使用它，反过来决定该补哪些 native primitives、哪些工具和数据缺失**；对外申请走 **inspect.com/AIE 的 waitlist**；「一起想得更大」的落点是**问团队而不是问个人**。
- **数字与专名全部核对一致，无需改动**：约 **75%** 的 Ramp 代码由 Inspect 撰写并发布、5 秒内拉起 sandbox、每人 **15 分钟** setup、**400 行 diff**、**2 月**的 Andrew bug 事件、Pragmatic Engineer 深度报道、Dylan Garcia、Slack / Linear / Datadog / OTEL / Cloudflare Workers。
- **我为了建模补的**（组织人数、时薪、每人每周节省、每月 PR 数、review 时间倍数、review 产能、自查误判率、追问转化率、事件频次）都标为「估」。
- 三个脚本只依赖 Python 标准库；输出为实跑结果，逐行可复现（无随机数，两次运行输出一致）。
- **撞题与边界**：本系列已发《[反 Slop 的三笔账](/blog/anti-slop-constraint-layering-coverage-revert-computed/)》（prose 规则为何不生效、约束下沉与回退止损）、《[软件工厂的三笔账](/blog/software-factory-fuel-trash-fencing-computed/)》（燃料、垃圾山与围栏）、《[自治等级的三笔账](/blog/autonomy-levels-payback-samplescope-computed/)》（自治分级的回本与样本量）、《[换掉 LLM 的三笔账](/blog/uipath-replace-llm-50x-tournament-distillation-computed/)》（编排层的分级升级与蒸馏）。那四篇讲**流程与规则**；本文讲**文化与信息流**——agent 接管大部分产出之后，人的时间、注意力与信任怎么重新分配。

## 一、讲者的骨架：技术不再是门槛之后，问题变了

**Inspect 是什么。** Ramp 的 collaborative coding agent：一年前立项自研，**每个 session 全量运行且默认 multiplayer**——你可以和 Inspect 本体、Slack、Linear 或任何内部集成一起协作。它早已不止写代码：内置 **design primitives、review agents、verification flows**，让任何 builder 从 prompt 一路走到 shipping；并且**全公司范围接通了 telemetry、数据库等数据与工具**。结果是 Ramp 约 **75% 的代码由 Inspect 撰写并发布**。

**年初公开分享时，人们追问的都是 plumbing**：5 秒内拉起 sandbox、接通内部 context、agent 多方协作。如今这些概念已被广泛采用，Inspect 自己也成了市面上的产品，**「技术不再是当年的门槛」**。所以这一讲换角度：**围绕 Inspect 建设文化的经验**。

**Lesson 1：造能杀死信息孤岛的工具。** Ramp 的思维方式是「一切从省时间省钱出发」：一个**数百到上千人的组织**里，**每人 15 分钟的 setup 成本**乘起来就是按天计的浪费。更糟的是 **frontier 移动太快**——agent 最佳实践不断翻新，**setup 成本不是一次性的**，而且新进展**不会均匀扩散**，最终导致组织内结果参差（disparate outcomes）。个人层面这或许是优势，但「**要赢就得所有人都在状态**」。

对策：**全公司只有一个 Inspect**。发现好用的 pattern 或工具，立刻推给整个组织；想自己折腾 setup 也行，**但 Inspect 永远是一个足够扎实的 baseline**。妙处在于「**我们从不需要强制使用 Inspect**」——**baseline 的存在本身就降低了大家各自造轮子的需求**。大多数改进对使用者是透明的：你照常使用，就在持续受益于全公司的迭代。

支撑这一点的现实判断是：**没有任何个人能始终掌握与 agent 协作的最优方式**，「即使这是你的全职工作，我们也都会漏掉东西、带有偏见和盲区」。于是**把改进收敛到单一工具上，等于把全公司的认知汇聚到一处**。

另一个副产品：**培训不再需要正式课程**。每个 Inspect session 在公司内**默认公开**，「**公开工作反而比私下工作更容易**」，于是大家默认 work in public。新人看队友在频道里的用法就能学会，甚至可以让 Inspect 去读某位同事最近的 session，总结他如何组织 prompt、如何拆解棘手问题。这同时反哺 Inspect 团队：**看到人们以未曾设想的方式使用产品，就知道该补哪些 native primitives、哪些工具和数据缺失**，形成 **self-sustaining loop**。

**Lesson 2：信任是在公开中建立的。** 「今年采纳 agent-driven coding，对每个工程师来说都是一场大规模的信任建设」。模型变强是一方面，更大的一部分是学会信任 agent 产出的东西。而对工具的信任大多来自向他人学习——但如果只把知识源限于「从公开演讲中获得变态快感的那批人」，画面仍不完整。Zach 提出的方向是 **knowledge sharing 的民主化**：与其围绕少数 leader 聚集，不如构建**天然共享所有人知识的系统**。

Inspect 的做法是让 session 成为 **living artifact**：PR 提上来，reviewer 看到的不是「**翻墙扔过来的 400 行 diff**」，而是**完整的对话、Inspect 用过的所有工具、前后截图，甚至还有在浏览器里点按操作的应用录屏**，用来证明它的产出确实站得住。**展示的不仅是改了什么，还有「为什么你可以信任它」。**

**Andrew 的 bug 案例**：二月，工程师 Andrew 报告了 Inspect 的一个 bug。Zach 让 Inspect 自查（Inspect 当时虽已接入 Datadog 一阵子，但**自身才刚开始被埋点**——主要由前端产品工程师构建，tracing 对他们而言是陌生概念），Inspect 回答「**是 instrumentation 导致了这个错误**」——**用来 debug 错误的埋点本身在制造错误**。Zach 和 Dylan 不信机器人的解释，Andrew 也不信，甩下一句「随便吧，我用 Claude Code」。但因为整个排查**发生在公开 thread 里**，大家持续追问：Dylan 让 Inspect 去读他们用的 telemetry library（OTEL）源码，这次得到具体结论——**该库调用 fetch 却从不读取或 cancel response body**，撞上当时 Cloudflare Workers 的平台限制（「毕竟这个库是 pre-AGI 时代写的」）。Inspect 打 patch，**更新 exporter 显式 cancel response body**，部署后错误清零。

修 bug 本身已不稀奇，**更重要的是 thread 里同步发生的社交剧情**：过去这类报告会变成一张 ticket、私下 debug、事后通知，「**有趣的工作都在私下完成**」；现在 Andrew 自然被卷入讨论，进而提出 Inspect 可以赋能的其他工作——**没有任何催促**，只是「这帮人在做很酷的事，我们可以一起做」。**一小时之内，一个体验糟糕的怀疑者变成了想一起建设的同事。**

**Lesson 3：一起想得更大。** Zach 直言今年让他难受的是**人们对操作者的敬畏之情如此浓厚**（官方英文此处转写残缺为 "how much reverence operator"）：AI 让个人能做更多是好事，但这不该是终局——**不向外构建、不协作、不分享进展与所学，「这一切会向内坍缩」**，我们只把自己当目标受众，不再从他人视角中成长。

Inspect 自己就是反例：它成了文化的一部分——全公司都认识它的形象，节日给它换装，埋彩蛋，随 Ramp 一起演化；「**不是每次迭代都完美，但每次迭代都是大家一起做的**」。

**ReviewBuddy 案例**：早期 Ramp 在各种现成 code review 产品间来回轮换。工程师 Daniel 和 Frangel 意识到 Inspect 已有由 PR 打开等事件触发的 **automation triggers**，完全可以自建——**他们没请示任何人**，像 Inspect 当年作为 side project 诞生一样，用 Inspect 加速，很快造出了全公司都喜爱的 review agent「**ReviewBuddy**」。这件事反过来逼 Inspect 团队重新定位产品：原本他们安于 Inspect「只是个 coding agent」，看到别人把它推向别处，才开始思考 Inspect 如何 full circle；「**如果没有这种自下而上的推动，Inspect 团队要花长得多的时间才能走到那一步**」。

结尾的行动号召：这周去问每个同事「我们一直想做却没做的事是什么」，然后一起把它建出来——「**再也没有不试的借口了，你和其他所有人用的是同样的模型**」。

## 二、增量一：统一 baseline 把改进从个人资产变成组织资产

```python
"""setup 成本的组织级账：15 分钟 x 人数，以及 baseline 为什么是组织资产。

数字取自我的精读笔记：Ramp 一切从省时间省钱出发——一个数百到上千人的组织里，每人 15 分钟的 setup
成本乘起来就是按天计的浪费；agent 最佳实践不断翻新，setup 成本不是一次性的，新进展不会均匀扩散，
最终导致组织内结果参差；对策是全公司只有一个 Inspect，「我们从不需要强制使用 Inspect」——
baseline 的存在本身就降低了大家各自造轮子的需求。
只依赖标准库；输出确定性。全部用 f-string。
"""
N_ORG = 800              # 组织人数（讲者说「数百到上千」，取中间值，估）
SETUP_MIN = 15.0         # 每人 setup 成本（分钟，讲者给的数字）
HOUR_COST = 150.0        # 工程师时薪（美元，估）
SAVE_PER_WEEK_MIN = 10.0 # 单人每周从统一 baseline 节省的时间（估）

print("一、一次 setup 的组织级成本")
total_min = N_ORG * SETUP_MIN
print(f"   {N_ORG} 人 x {SETUP_MIN:.0f} 分钟 = **{total_min:,.0f} 分钟 = {total_min / 60:,.0f} 人时**")
print(f"   按 ${HOUR_COST:.0f}/小时 -> **${total_min / 60 * HOUR_COST:,.0f}**")
print()
print("二、但 setup 不是一次性的（frontier 移动太快）")
print(f"{'更新频率':<16}{'年化 setup 成本(人时)':<24}{'年化人力成本':<20}")
for per_year in (1, 4, 12):
    h = N_ORG * SETUP_MIN * per_year / 60
    print(f"{str(per_year) + ' 次/年':<16}{h:>23,.0f}{'$' + format(h * HOUR_COST, ',.0f'):>19}")
print()
print("   => 判据：**setup 成本要乘以「最佳实践更新的频率」才是年化账**；")
print("      frontier 移动越快，这项成本越大——所以它不是一个一次性投入，是一个持续税。")
print()
print("三、baseline 的真正价值：把改进从个人资产变成组织资产")
print(f"{'一项改进的受益面':<28}{'每次改进的年化收益':<24}{'倍数'}")
per_person = SAVE_PER_WEEK_MIN * 52
print(f"{'各人各自摸索（受益 1 人）':<28}{per_person:>22,.0f} 分钟{1:>6}")
label2 = "统一到单一 baseline（受益 " + str(N_ORG) + " 人）"
print(f"{label2:<28}{per_person * N_ORG:>21,.0f} 分钟{N_ORG:>6}x")
print()
print(f"   => 判据：**一次改进若只惠及 1 个人，它是个人资产；若能惠及全公司，它是组织资产**——")
print(f"      统一 baseline 把前者变成后者，倍数就是人数（{N_ORG}x）。")
print("      这也解释了讲者那句「我们从不需要强制使用 Inspect」：")
print("      **baseline 本身的存在就消除了「各自造轮子」的动机**，因为轮子已经是最好的那个。")
print()
print("四、组织内结果参差的代价（难量化，只给机制）")
print("   讲者说「个人层面这或许是优势，但『要赢就得所有人都在状态』」。")
print("   => 判据：**分散探索产生的是方差，统一 baseline 产生的是下限**；")
print("      而组织级竞争力由下限决定，不由最强者决定。")
```

输出：

```text
一、一次 setup 的组织级成本
   800 人 x 15 分钟 = **12,000 分钟 = 200 人时**
   按 $150/小时 -> **$30,000**

二、但 setup 不是一次性的（frontier 移动太快）
更新频率            年化 setup 成本(人时)         年化人力成本              
1 次/年                               200            $30,000
4 次/年                               800           $120,000
12 次/年                            2,400           $360,000

   => 判据：**setup 成本要乘以「最佳实践更新的频率」才是年化账**；
      frontier 移动越快，这项成本越大——所以它不是一个一次性投入，是一个持续税。

三、baseline 的真正价值：把改进从个人资产变成组织资产
一项改进的受益面                    每次改进的年化收益               倍数
各人各自摸索（受益 1 人）                                 520 分钟     1
统一到单一 baseline（受益 800 人）                  416,000 分钟   800x

   => 判据：**一次改进若只惠及 1 个人，它是个人资产；若能惠及全公司，它是组织资产**——
      统一 baseline 把前者变成后者，倍数就是人数（800x）。
      这也解释了讲者那句「我们从不需要强制使用 Inspect」：
      **baseline 本身的存在就消除了「各自造轮子」的动机**，因为轮子已经是最好的那个。

四、组织内结果参差的代价（难量化，只给机制）
   讲者说「个人层面这或许是优势，但『要赢就得所有人都在状态』」。
   => 判据：**分散探索产生的是方差，统一 baseline 产生的是下限**；
      而组织级竞争力由下限决定，不由最强者决定。
```

三处结论：

**第一，一次 setup 的组织级成本是 12,000 分钟 = 200 人时。** 800 人（讲者说「数百到上千人」，取中间值）× 15 分钟 → 按 $150/小时估 ≈ **$30,000**。**判据：这类成本永远要乘以人数才看得出量级**——单看「15 分钟」毫无感觉。

**第二，但 setup 不是一次性的，这是一项持续税。** 按「最佳实践更新的频率」年化：每年 1 次 → **200 人时/年**；4 次 → 800 人时；12 次 → **2,400 人时**（≈ **$360,000/年**，估）。**判据：frontier 移动越快，这项成本越大**——所以它不是一个一次性投入，而是**乘在每次前沿变动上的持续税**。

**第三，baseline 的真正价值是倍数。** 一项改进若只惠及 1 个人，它是个人资产；若能惠及全公司，它是组织资产——**倍数就是人数（800×）**。**判据：这解释了「我们从不需要强制使用 Inspect」**——**baseline 的存在本身就消除了「各自造轮子」的动机**，因为轮子已经是最好的那个。

**第四，组织内结果参差的代价只能给机制。** 讲者说「个人层面这或许是优势，但『要赢就得所有人都在状态』」。**判据：分散探索产生的是方差，统一 baseline 产生的是下限；而组织级竞争力由下限决定，不由最强者决定。**

## 三、增量二：75% 的代码吃掉 78.3% 的 review 时间

```python
"""75% 的代码由 agent 写之后：代码份额不等于 review 负载份额。

数字取自我的精读笔记：Ramp 约 75% 的代码由 Inspect 撰写并发布；reviewer 看到的不是「翻墙扔过来的
400 行 diff」，而是完整的对话、Inspect 用过的所有工具、前后截图，甚至还有在浏览器里点按操作的
应用录屏，用来证明它的产出确实站得住。
只依赖标准库；输出确定性。全部用 f-string。
"""
AGENT_SHARE = 0.75       # 由 agent 撰写并发布的代码占比（讲者给的数字）
PR_PER_MONTH = 400       # 每月 PR 数（估）
REVIEW_HUMAN = 1.0       # 人写 PR 的 review 时间（当量）
REVIEW_AGENT = 1.2       # agent PR 的 review 时间倍数（估：diff 更大）
REVIEW_LIVING = 0.6      # 配上 living artifact 后的倍数（估）
REVIEW_CAP = 20          # 每人每月能 review 的 PR 数（估）

print("一、review 负载的构成")
agent_pr = PR_PER_MONTH * AGENT_SHARE
human_pr = PR_PER_MONTH * (1 - AGENT_SHARE)
agent_load = agent_pr * REVIEW_AGENT
human_load = human_pr * REVIEW_HUMAN
print(f"   每月 {PR_PER_MONTH} 个 PR：agent 写 {agent_pr:.0f} 个、人写 {human_pr:.0f} 个")
print(f"   review 时间当量：agent {agent_load:.0f}、人 {human_load:.0f}，合计 {agent_load + human_load:.0f}")
print(f"   -> **agent 的代码份额 {AGENT_SHARE:.0%}，但吃掉的 review 时间份额 "
      f"{agent_load / (agent_load + human_load):.1%}**")
print()
print("   => 判据：**代码产出的份额与 review 负载的份额不是同一个数**——")
print("      瓶颈从「写代码」转移到了「看代码」，而且转移得比 75% 更靠前。")
print()
print("二、living artifact 把 review 时间压回去")
for label, mult in (("只有 diff", REVIEW_AGENT), ("配 living artifact", REVIEW_LIVING)):
    load = agent_pr * mult + human_load
    print(f"   {label:<22} agent review 负载 {agent_pr * mult:.0f} -> "
          f"占总量 **{agent_pr * mult / load:.1%}**")
print()
print("   => 判据：**living artifact 的价值不在「让 reviewer 更信」，在「把 review 时间从 "
      "%.1f 压回 %.1f」**——" % (REVIEW_AGENT, REVIEW_LIVING))
print("      信任是副产品，时间是硬约束。")
print()
print("三、review 产能是硬约束")
for label, mult in (("只有 diff", REVIEW_AGENT), ("配 living artifact", REVIEW_LIVING)):
    need = (agent_pr * mult + human_load) / REVIEW_CAP
    print(f"   {label:<22} 需要的全时人力 = **{need:.1f} 人**（每人每月 review {REVIEW_CAP} 个，估）")
print()
need_diff = (agent_pr * REVIEW_AGENT + human_load) / REVIEW_CAP
need_living = (agent_pr * REVIEW_LIVING + human_load) / REVIEW_CAP
print(f"   => 判据：**若 review 产能不变，agent 写代码会直接挤占人的时间**——")
print(f"      每月 {PR_PER_MONTH} 个 PR 需要 **{need_diff:.0f} 人/月**的纯 review 时间（只有 diff），")
print(f"      配上 living artifact 降到 **{need_living:.0f} 人/月**（省 {need_diff - need_living:.0f} 人），")
print("      而人同时还要写代码；**所以「agent 写 75%」必须配一条 review 侧的策略**，")
print("      否则产出会被瓶颈吃掉。")
```

输出：

```text
一、review 负载的构成
   每月 400 个 PR：agent 写 300 个、人写 100 个
   review 时间当量：agent 360、人 100，合计 460
   -> **agent 的代码份额 75%，但吃掉的 review 时间份额 78.3%**

   => 判据：**代码产出的份额与 review 负载的份额不是同一个数**——
      瓶颈从「写代码」转移到了「看代码」，而且转移得比 75% 更靠前。

二、living artifact 把 review 时间压回去
   只有 diff                agent review 负载 360 -> 占总量 **78.3%**
   配 living artifact      agent review 负载 180 -> 占总量 **64.3%**

   => 判据：**living artifact 的价值不在「让 reviewer 更信」，在「把 review 时间从 1.2 压回 0.6」**——
      信任是副产品，时间是硬约束。

三、review 产能是硬约束
   只有 diff                需要的全时人力 = **23.0 人**（每人每月 review 20 个，估）
   配 living artifact      需要的全时人力 = **14.0 人**（每人每月 review 20 个，估）

   => 判据：**若 review 产能不变，agent 写代码会直接挤占人的时间**——
      每月 400 个 PR 需要 **23 人/月**的纯 review 时间（只有 diff），
      配上 living artifact 降到 **14 人/月**（省 9 人），
      而人同时还要写代码；**所以「agent 写 75%」必须配一条 review 侧的策略**，
      否则产出会被瓶颈吃掉。
```

三处结论：

**第一，代码产出的份额与 review 负载的份额不是同一个数。** 每月 400 个 PR（估）中 agent 写 300 个、人写 100 个；agent PR 的 review 时间是人的 1.2 倍（估，diff 更大）→ **agent 的代码份额 75%，但吃掉的 review 时间份额 78.3%**。**判据：瓶颈从「写代码」转移到了「看代码」，而且转移得比 75% 更靠前**——因为 agent 写的 diff 更大、更需要解释。

**第二，living artifact 的价值不在「让 reviewer 更信」，在「把 review 时间压回去」。** 配齐完整对话、工具调用、前后截图与录屏后，review 时间倍数从 1.2 降到 0.6（估）→ agent PR 的 review 负载占比从 **78.3% 降到 64.3%**。**判据：信任是副产品，时间是硬约束**——讲者讲的是「为什么你可以信任它」，但它在工程上真正改变的是**reviewer 每分钟能过掉多少 PR**。

**第三，review 产能是硬约束，而且它有价格。** 每人每月 review 20 个 PR（估）→ 每月 400 个 PR 需要 **23 人/月**的纯 review 时间（只有 diff），配上 living artifact 降到 **14 人/月**（省 9 人）。**判据：「agent 写 75%」必须配一条 review 侧的策略**，否则产出会被瓶颈吃掉——而**人同时还要写代码**，所以这 14~23 人不是白捡的，是从写代码的时间里挪出来的。

## 四、增量三：公开追问是把错误归因转成正确根因的通道

```python
"""公开追问的账：它是把 agent 的错误归因转成正确根因的通道。

数字取自我的精读笔记：Andrew 的 bug 案例——Inspect 自查回答「是 instrumentation 导致了这个错误」，
用来 debug 错误的埋点本身在制造错误；Zach 和 Dylan 不信机器人的解释，Andrew 也不信，甩下一句
「随便吧，我用 Claude Code」；但因为整个排查发生在公开 thread 里，大家持续追问，最终 Dylan 让
Inspect 去读 OTEL 源码，得出具体结论（该库调用 fetch 却从不读取或 cancel response body，撞上当时
Cloudflare Workers 的平台限制），Inspect 打 patch，部署后错误清零；一小时之内，一个体验糟糕的怀疑者
变成了想一起建设的同事。
只依赖标准库；输出确定性。全部用 f-string。
"""
Q_WRONG = 0.30           # agent 自查给出错误归因的概率（估）
P_FIXED = 0.80           # 公开追问能把错误归因转成正确根因的概率（估）
EVENTS_PER_MONTH = 800   # 每月「怀疑者事件」数（= 组织人数 × 每人每月 1 次，估）
CONTRIB_PRIVATE = 0      # 私有路径下，报告人转化为贡献者的次数（估）
CONTRIB_PUBLIC = 1       # 公开路径下，每次事件产出 1 个新点子（估）
HOUR_WINDOW = 1.0        # 讲者给的转化窗口（小时）

print("一、两种路径下根因找对的概率")
p_private = 1 - Q_WRONG
p_public = (1 - Q_WRONG) + Q_WRONG * P_FIXED
print(f"   私有路径（报告 -> ticket -> 私下 debug -> 事后通知，无人追问）：")
print(f"      根因找对 = 1 - {Q_WRONG:.0%} = **{p_private:.0%}**")
print(f"   公开路径（公开 thread + 持续追问）：")
print(f"      根因找对 = (1 - {Q_WRONG:.0%}) + {Q_WRONG:.0%} x {P_FIXED:.0%} = **{p_public:.0%}**")
print(f"   -> 差 **{(p_public - p_private) * 100:.0f} 个百分点**")
print()
print("   => 判据：**公开追问的价值 = 把 agent 的错误归因转成正确根因的通道**；")
print("      agent 的第一次自查给出的是「instrumentation 导致了这个错误」——")
print("      **用来 debug 错误的埋点本身在制造错误**，这种二阶错误只有人持续追问才会被拆开。")
print()
print("二、更值钱的那个副产品：报告人没有被交出去")
print(f"{'路径':<26}{'每月事件':<14}{'报告人留在回路里':<20}{'每月新点子':<14}")
print(f"{'私有（ticket + 私下）':<26}{EVENTS_PER_MONTH:>12}{0:>18}{EVENTS_PER_MONTH * CONTRIB_PRIVATE:>13}")
print(f"{'公开（公开 thread）':<26}{EVENTS_PER_MONTH:>12}{EVENTS_PER_MONTH:>18}"
      f"{EVENTS_PER_MONTH * CONTRIB_PUBLIC:>13}")
print()
print(f"   => 判据：**私有路径每次事件丢掉 1 个潜在贡献者**（Andrew 交出问题就退出了）；")
print(f"      公开路径按讲者说的「{HOUR_WINDOW:.0f} 小时之内」把怀疑者变成共同建设者，")
print(f"      每月多出约 {EVENTS_PER_MONTH * (CONTRIB_PUBLIC - CONTRIB_PRIVATE):,} 个点子（估）。")
print("      讲者的原话：过去「有趣的工作都在私下完成」。")
print()
print("三、这个机制的边界（必须说清）")
print("   前提一：公开是**默认**的（每个 Inspect session 在公司内默认公开）——不是选择性公开。")
print("   前提二：追问必须有人做（讲者案例里是 Dylan 让 Inspect 去读 OTEL 源码）。")
print("   前提三：**结论要落到 patch**：Inspect 打了 patch、更新 exporter 显式 cancel response body，")
print("            部署后错误清零 —— 没有这一步，公开讨论只是情绪价值。")
print("   => 判据：**公开本身不产生信任，公开 + 追问 + 落地这三件事一起才产生信任**；")
print("      少任何一环，「公开」就退化成公开的噪声。")
```

输出：

```text
一、两种路径下根因找对的概率
   私有路径（报告 -> ticket -> 私下 debug -> 事后通知，无人追问）：
      根因找对 = 1 - 30% = **70%**
   公开路径（公开 thread + 持续追问）：
      根因找对 = (1 - 30%) + 30% x 80% = **94%**
   -> 差 **24 个百分点**

   => 判据：**公开追问的价值 = 把 agent 的错误归因转成正确根因的通道**；
      agent 的第一次自查给出的是「instrumentation 导致了这个错误」——
      **用来 debug 错误的埋点本身在制造错误**，这种二阶错误只有人持续追问才会被拆开。

二、更值钱的那个副产品：报告人没有被交出去
路径                        每月事件          报告人留在回路里            每月新点子         
私有（ticket + 私下）                    800                 0            0
公开（公开 thread）                      800               800          800

   => 判据：**私有路径每次事件丢掉 1 个潜在贡献者**（Andrew 交出问题就退出了）；
      公开路径按讲者说的「1 小时之内」把怀疑者变成共同建设者，
      每月多出约 800 个点子（估）。
      讲者的原话：过去「有趣的工作都在私下完成」。

三、这个机制的边界（必须说清）
   前提一：公开是**默认**的（每个 Inspect session 在公司内默认公开）——不是选择性公开。
   前提二：追问必须有人做（讲者案例里是 Dylan 让 Inspect 去读 OTEL 源码）。
   前提三：**结论要落到 patch**：Inspect 打了 patch、更新 exporter 显式 cancel response body，
            部署后错误清零 —— 没有这一步，公开讨论只是情绪价值。
   => 判据：**公开本身不产生信任，公开 + 追问 + 落地这三件事一起才产生信任**；
      少任何一环，「公开」就退化成公开的噪声。
```

三处结论：

**第一，公开追问把根因找对的概率从 70% 提到 94%。** agent 自查有 30% 的概率给出错误归因（估）→ 私有路径下根因找对 **70%**；公开路径下错误归因有 80%（估）被追问翻成正确根因 → **94%**，差 **24 个百分点**。**判据：公开追问的价值 = 把 agent 的错误归因转成正确根因的通道**——Andrew 那个案例里，agent 的第一次自查给出的是「是 instrumentation 导致了这个错误」，而**用来 debug 错误的埋点本身在制造错误**；**这种二阶错误只有人持续追问才会被拆开**。

**第二，更值钱的副产品是：报告人没有被交出去。** 私有路径（报告 → ticket → 私下 debug → 事后通知）下每次事件丢掉 1 个潜在贡献者；公开路径按讲者说的「一小时之内」把怀疑者变成共同建设者，每月 800 次事件（估）多出约 **800 个点子**（估）。**判据：讲者的原话是「有趣的工作都在私下完成」**——公开真正改变的不是流程，是**人还在不在回路里**。

**第三，这个机制有三条前提，缺一环就退化成公开的噪声。** ① **公开是默认的**（每个 Inspect session 在公司内默认公开），不是选择性公开；② **追问必须有人做**（讲者案例里是 Dylan 让 Inspect 去读 OTEL 源码）；③ **结论要落到 patch**——Inspect 更新 exporter 显式 cancel response body，部署后错误清零。**判据：公开本身不产生信任，公开 + 追问 + 落地这三件事一起才产生信任。**

## 五、把三个模型套回本章（判据清单）

1. **setup 成本的组织级账**：800 人 × 15 分钟 = **12,000 分钟 = 200 人时**（≈ $30,000，估）。
2. **setup 要乘以「最佳实践更新频率」才是年化账**：4 次/年 → 800 人时；12 次/年 → **2,400 人时**（≈ $360,000）。
3. **统一 baseline 的倍数 = 人数**：一项改进从个人资产变组织资产，**800×**。
4. **分散探索产生方差，统一 baseline 产生下限**；组织级竞争力由下限决定。
5. **75% 的代码吃掉 78.3% 的 review 时间**（review 倍数 1.2 估）→ **瓶颈从写代码搬到看代码**。
6. **living artifact 把 review 倍数 1.2 → 0.6**，agent PR 负载占比 **78.3% → 64.3%**。
7. **review 产能的代价**：每月 400 个 PR 需要 **23 人/月**（只有 diff）或 **14 人/月**（living artifact）。
8. **公开追问把根因找对率 70% → 94%**（自查误判 30% 估、追问转化 80% 估）。
9. **私有路径每次事件丢掉 1 个潜在贡献者**；公开路径每月多出约 **800 个点子**（估）。
10. **公开 + 追问 + 落地，三件事缺一不可**；只公开不追问 = 公开的噪声。

## 六、这一章不重复已发的内容

- **prose 规则为何不生效、约束下沉与回退止损**：见《[反 Slop 的三笔账](/blog/anti-slop-constraint-layering-coverage-revert-computed/)》——那篇讲**代码生成后**如何把规则变成机械检查；本文讲**代码生成的组织环境**（谁来 review、信息怎么流）。
- **燃料、垃圾山与围栏**：见《[软件工厂的三笔账](/blog/software-factory-fuel-trash-fencing-computed/)》——那篇算**单个软件工厂**的资源账；本文算**整个组织**的 setup 成本与 review 负载。
- **自治分级的回本与样本量**：见《[自治等级的三笔账](/blog/autonomy-levels-payback-samplescope-computed/)》——那篇讲**分级放权**的收益；本文讲**人机协作的另一种分级**：把「谁来 review 什么」也分级。
- **编排层的分级升级与蒸馏**：见《[换掉 LLM 的三笔账](/blog/uipath-replace-llm-50x-tournament-distillation-computed/)》——那篇是**系统 One/System Two 的自动升级**；本文是**人如何升级对 agent 的信任**（Andrew 的案例）。

## 七、这三个模型判不了什么

- **组织人数（估 800）、时薪（估 $150）、每人每周节省（估 10 分钟）、每月 PR 数（估 400）、review 时间倍数（估 1.2 / 0.6）、每人每月 review 产能（估 20）、agent 自查误判率（估 30%）、追问转化率（估 80%）、每月怀疑事件数（估 800）全是估的**。其中**review 时间倍数是第二篇最敏感的参数**：倍数若为 1.0（agent 的 diff 不比人难读），75% 的代码就只占 75% 的 review 时间，第二篇的整个结论会塌掉。
- **讲者给的 75% 是「由 Inspect 撰写并发布」**，**没有说是「首次提交」还是「最终合并」**，也没给 PR 数量分布。若 agent 更擅长写小 PR（数量多、单个小），review 负载的份额会低于 78.3%；若它写大 PR，则更高。
- **「每人 15 分钟 setup」是讲者举的一个数量级例子**，不是 Ramp 的实测统计；我把它乘以人数得到 200 人时，是**把例子的量级当成了可外推的均值**。
- **第三篇的两个概率（30% / 80%）完全是我设的**——Andrew 只是一个案例，n=1。**这两个数字支撑不了任何统计结论**，只能说明「公开追问有明确的正向机制」以及「若自查误判率与追问转化率是这些量级，差距有多大」。
- **「每月 800 个点子」是把「每个怀疑者事件产出 1 个新点子」当成的**——讲者只说了 Andrew 那一次转化，没有给出转化率。
- **没有算「公开」的隐性成本**：session 全默认公开意味着**每个 session 的对话、工具调用、截图、录屏都要被留存与可见**，这有存储成本，也有「不适合公开的工作」这一类工作的边界问题——讲者没谈。
- **没有算 Inspect 团队自身的成本**：一个全公司 800 人都在用、还在被用户以「未曾设想的方式」使用的工具，其工程投入、维护与响应速度是巨大成本，而 75% 这个数字掩盖了它。
- **没有算「review 23 人/月」与「写代码」之间的真实替代关系**——我只把 review 当成独立的产能池；实际上 reviewer 与作者是同一批人，且高质量 review 往往发生在写的过程中（与本文的 living artifact 机制有关）。
- **Daniel 与 Frangel 的 ReviewBuddy 是「自下而上」的成功案例**，讲者没有讲自下而上失败的例子——**这属于幸存者偏差**，我在正文保留了讲者自己的判断（「Inspect 团队要花长得多的时间才能走到那一步」），但没有为其失败率建模。

## FAQ（八、常见问题）

**「全公司只有一个 Inspect」为什么不靠强制？** 因为 **baseline 的存在本身就消除了「各自造轮子」的动机**——轮子已经是最好的那个，照常使用就持续受益于全公司的迭代。**判据：一次改进若只惠及 1 个人是个人资产，惠及全公司才是组织资产，倍数就是人数。**

**setup 成本到底多大？** 800 人 × 15 分钟 = **12,000 分钟 = 200 人时**（≈ $30,000，估）；但它**不是一次性的**——按最佳实践每年更新 4 次就是 800 人时，12 次就是 **2,400 人时**。**判据：frontier 移动越快，这项成本越大**。

**75% 的代码由 agent 写，瓶颈就变成瓶颈了吗？** 没有，**瓶颈搬到了 review**：代码份额 75%，但 agent PR 吃掉 **78.3%** 的 review 时间（因为 diff 更大）。而 living artifact（完整对话 + 工具调用 + 前后截图 + 录屏）能把 review 倍数从 1.2 压到 0.6，负载份额回到 **64.3%**，每月省下 **9 人**的 review 时间。

**「公开工作」具体公开了什么？** 不只是 diff：reviewer 看到**完整的对话、Inspect 用过的所有工具、前后截图，甚至在浏览器里点按操作的应用录屏**。**判据：展示的不仅是改了什么，还有「为什么你可以信任它」**——而且注意它的工程作用是**压 review 时间**，信任只是副产品。

**公开讨论真的能解决 bug 吗？** Andrew 那个案例里，agent 自查给的是**错误归因**（「是 instrumentation 导致了这个错误」——**用来 debug 错误的埋点本身在制造错误**）；是公开 thread 里持续的追问，最后让 Dylan 让 Inspect 去读 OTEL 源码，才找到「该库调用 fetch 却从不读取或 cancel response body」。模型上：自查误判 30%（估）时，私有路径根因找对率 **70%**、公开追问后 **94%**。

**「一小时把怀疑者变成同事」能规模化吗？** 机制上能——私有路径（ticket + 私下 debug + 事后通知）**每次事件都把报告人交了出去**，公开路径把他留在回路里。按每月 800 次怀疑事件（估）算，公开路径每月多出约 **800 个点子**（估）。但讲者只给了一个案例，**没有转化率数据**。

**ReviewBuddy 这个案例说明了什么？** **自下而上也能长出产品**：Daniel 和 Frangel 意识到 Inspect 已有 automation triggers，**没请示任何人**，用 Inspect 加速造出了 ReviewBuddy。这反过来逼 Inspect 团队重新定位（原本安于「只是个 coding agent」）。讲者的判断：「**如果没有这种自下而上的推动，Inspect 团队要花长得多的时间才能走到那一步**。」注意这是**幸存者偏差**——讲者没讲失败的自下而上案例。

**Lesson 3 到底在担心什么？** 担心的是**人们对操作者的敬畏之情**让能力向内坍缩：不向外构建、不协作、不分享进展与所学，「我们只把自己当目标受众，不再从他人视角中成长」。官方英文此处转写残缺（"how much reverence operator"），官方中文作「人们对操作者的敬畏之情如此浓厚」——**没有「独狼操作者」的说法**。**判据：AI 让个人能做更多是好事，但这不该是终局。**

## 出处

- 源（我的精读笔记，已按官方稿校订）：`02-课程体系/AIE-Code-Summit-2026/01-软件工厂与反Slop/Zach Bruggeman - How to build an agent that builds the culture.md`。
- 演讲：AIE Code Summit 2026 Day 1 · Mainstage《How to build an agent that builds the culture》，讲者 Zach Bruggeman（Ramp · Principal Engineer），官方录屏 07:30:04–07:44:08、直播回放 7:50:14–8:03:38（两套时间戳相差约 20 分钟，不可混用）；官方议程见 [ai.engineer/code/2026](https://ai.engineer/code/2026/schedule)。官方 Day 1 中英对照演讲稿随大会发放；本文按导读式处理，不引用官方译稿原文、不搬附件图。
- 官方稿的修正（Frangel、ReviewBuddy 连写与官方内部两种写法并存、**「独狼操作者」属自行补全**、录屏并非出自 verification agent、telemetry library（OTEL）、更新 exporter 显式取消响应体、「数百到上千人的组织」、金句的官方残缺转写）与官方补充（Inspect 自身刚开始 instrumentation、**四方互不信任 "nobody here is really trusting anybody"**、ReviewBuddy 与 Inspect 同源、self-sustaining loop、inspect.com/AIE waitlist、落点是问团队）已在正文说明。
- **讲者给的数字（约 75% 的代码由 Inspect 撰写并发布、5 秒 sandbox、每人 15 分钟 setup、400 行 diff、2 月的 Andrew bug 事件）均与官方稿核对一致**，属**讲者陈述**，非我的实测、非基准测试。
- 本文三个脚本为自写增量，仅依赖 Python 标准库，在 Python 3.14.9 上实跑通过，输出与正文结果块逐行一致（三段计算均不含随机数，两次运行输出一致）。
