---
title: "Neolab 三笔账：剪枝、一次前向与 pivot"
date: "2026-11-28"
description: "读完 AIE 2026《cloudflare is a neolab》精读笔记后，Neolab 三笔账补三个可跑的模型：一次 forward pass 在 N=500 时省 500 倍调用、250 倍注意力，代价是只适合答案空间小的任务；pivot 的账是信号到启动 3 天、启动到上线 16 天。"
tldr: "从我读完的 AIE 2026《cloudflare is a neolab》精读笔记出发，补三个可跑的模型：CI triage 里把工具 **40 -> 10**、轮次 **6 -> 1** 后 token 从 40k 降到 1.8k（22 倍），但按输入长度平方算计算量差 **137 倍**——端到端却只快 **1.87 倍**，反推出 **LLM 只占总时延 47%**；「一次 forward pass」相对自回归在 N=500 时省 **500 倍**调用、**250 倍**注意力，代价是它只适合**答案空间小**的任务；pivot 的账是 **信号到启动 3 天 + 启动到上线 16 天**，deliberation 占掉 **44%**。"
keywords: ["neolab", "System One", "工具剪枝", "clef", "clairic"]
taxonomies:
  tags: ["AI工程", "平台工程", "技术深度", "大会笔记"]
---

**Neolab 三笔账**要算清的是：把 LLM 调用从 6 次砍到 1 次之后，端到端到底快了多少、剩下的时间花在哪，以及一个「不被限于此」的实验室该怎么排自己的时钟。我读完 AIE Code Summit 2026 那场《cloudflare is a neolab》之后，最想验证的是它那句「**Cloudflare was not wrong here, we're just early**」背后的工程账——能不能算出来。这篇把它算出来。

## 口径说明

- 源是我自己的精读笔记 `02-课程体系/AIE-Code-Summit-2026/02-System-One-模型/Michelle Chen - cloudflare is a neolab.md`（约 9,602 字，已按官方 Day 1 中英对照演讲稿逐条校订）。官方稿是**中英对照全文**，本文按**导读式**处理：**不引用译文原文、不搬附件图**。
- **官方稿的修正（我的笔记里有逐条表格，正文采用修正后的写法）**：① 团队决定入场的时点是「**生日周前三周**」（three weeks before birthday week），**不是**「ChatGPT 爆发后三周」——两者不是同一件事；② 厂商名官方作 **TypeSafe**（不是 Typesafe）；③ 官方原话 "It **scales quadratically**" 指的是**计算量随序列长度二次方增长**（自回归解码的代价），**不是**「扩展能力」；④ 金句的重点在后半句——**网络延迟重新变得重要**；⑤ 「万事俱备，只欠东风」是据官方中文稿「东风来了 / 东风来临了」还原的**意译**，官方英文只写 "which means **everything is ready here, all that's missing**"；⑥ **「成本低 72%」在官方稿里没有对应**——官方只说 "**Less expensive**"（以及 "about 94% less tokens"），这个数字属待核项，本文不引用；⑦ 日志规模官方原话是 "all **300, 600** lines of logs"，是**两三百到六百行**的区间，不是「600 行」。
- **官方补充的要点**：① 讲者交代了为什么用 Kierkegaard 那句「生活只能从后往前理解，但必须向前去生活」——**上周末 Anthropic 恰好发了一篇博客用了同一句**，她仍决定照用；② 第二个哲学引言的完整英文落点是**不可预测性 + 必须极度 reactive**："you can't really predict where the wind is going to come from or how it's going to come"；③ 官方明确 **Jev 是闭源的**（"But Jev was close source"），Cloudflare 无法把它托管到自家基础设施上——**这才是自研版本的直接动因**；④ neolab 的定义性能力是「**我们不受限于此**——如果因为闭源或监管风险缺某个模型，我们可以自己创造」；⑤ demo 有实时性因素：Workers AI 的使用有明显昼夜节律，"we're in the middle of the **workday**"——现场跑的正是工作日高峰；⑥ **官方稿对 LLM 调用次数有两处不同说法**：一处说 "**Six** LLM calls versus one"，另一处说 "We shrunk our LLM calls from **five** down to one"，而更早一处说 "this is like **five** back and forths with GLM 5.3"——**五对应工具调用往返轮次、六对应 LLM 调用次数**，两者不必然矛盾，但引用时应注明是官方稿的**两处不同口径**。
- **我为了建模补的**（每轮新增输出 token、单个工具定义的 token 数、答案空间的取值、每轮评估耗时）都标为「估」。
- 三个脚本只依赖 Python 标准库；输出为实跑结果，逐行可复现（无随机数，两次运行输出一致）。
- **撞题与边界**：本系列已发《[平台侧的三笔账](/blog/agent-platform-alert-fanout-fair-queue-proof-coverage-computed/)》（告警扇出、公平排队与自证比例）、《[运行时三笔账](/blog/agent-runtime-deploy-checkpoint-cow-trajectory-compaction-computed/)》（部署节奏、机器快照与历史存储）、《[三拐点三笔账](/blog/three-inflections-window-felonybench-vibe-iteration-computed/)》（能力窗口、能力代理与迭代算术）。那三篇讲**系统怎么搭**与**行业时间轴**；本文讲**一个平台自己改架构时的账**：工具列表、调用方式与时钟。

## 一、讲者的骨架：16 年四层积木，等一阵风

**开场是倒叙。** 她引用 Kierkegaard：「生活只能向后理解，但必须向前度过」——整场演讲就是「向后看」解释 Cloudflare 如何一步步凑齐成为 neolab 的拼图。**四层积木按时间线叠加**：① **基础设施（2010）**——Cloudflare 以 CDN 起家，为了「尽可能快地服务用户」，数据中心遍布全球、贴近用户，这与计算集中在 US-East/US-West 的传统 hyperscaler 是完全不同的范式；② **Compute 原语（2017 起）**——Workers（serverless，毫秒级冷启动，对比当时租用整台 VM 的模式）、Durable Objects（有状态）、Containers（2025，补齐需要 VM 的工作负载）；③ **Storage 原语**——KV、R2 对象存储、D1 数据库，目标是让用户在 Cloudflare 上构建完整的有状态全栈应用；④ **模型（2023 起）**——ChatGPT 爆火后，团队在**生日周前三周**聚在一起开会决定入场，推出 Workers AI，把 GPU 加进全球网络，同样分布式贴近用户。

**edge 的假设：不是错了，是早了。** Workers AI 的原始假设是：**模型会越来越小，网络延迟会越来越重要**，因此首发都是能塞进分布式小硬件的小模型。现实恰好相反——模型从 **7B**（当时的 frontier 规模）涨到 **3T 参数**，延迟的重要性被稀释。Cloudflare 的选择是 pivot：**2026 年 3 月**起以 serverless API 形式托管 Kimi、GLM、DeepSeek 等万亿参数大模型；Michelle 承认这在托管大模型的赛道上「入局很晚」，是权衡后的自觉决策——**大模型托管不符合分布式基础设施的故事，但符合开发者平台的叙事**。至此 agent cloud 的故事齐了：agent 跑在 Workers/Durable Objects 上（执行任务时唤醒、空闲时休眠），用 storage 原语读写数据，由大模型驱动。但「总感觉缺了一块」——**托管的大模型与 Workers AI 的设计初衷并不契合**。

**东风：Jev 与 System One 范式。** 她抛出中文典故「**万事俱备，只欠东风**」（官方英译 "everything is ready here, all that's missing"），并强调**你无法预测风从哪里来、又会如何变化**——风来时必须极快地反应。**2026 年 9 月 15 日**，**TypeSafe** 发布 **Jev**，提出 **System One** 模型概念：对比 autoregressive LLM（逐 token 生成、**计算量随长度二次方增长**、慢且贵），System One 只做**一次 forward pass** 就产出**可用于决策的结果**。时机恰到好处：大家已经开始受够 LLM 的成本、延迟，以及读 reasoning trace 时的血压升高。**System One 不是取代 LLM，而是把机械性工作从大模型手里接走**，两者 tandem 互补——而这正是 Workers AI 当年的 small & fast 假设：**「Cloudflare was not wrong here, we're just early. With these small and fast models, the network latency became important again.」**

**但 Jev 是闭源的**，Cloudflare 无法把它托管到自家基础设施上。于是决定自己造：**9 月 18 日**（Jev 发布仅 **3 天**后）开始实验，内部用**一周** deliberation 决定是否进入 neolab 这片全新领域（要不要设立这个预期？能不能兑现？），某个**周五晚上**拍板「let's just go for it」，**用一个周末 48 小时训出模型，下一周发布**——这就是 **clef**（decision model）。**clef 把决策权还给 agent**：不必让 LLM 推理几分钟才做一个决定，也不必 human-in-the-loop 被人的作息打断 24/7 运行的 agent——**在代码里程序化地做出决策**；更快更便宜，LLM 留给「meaningful work」，clef 负责 fast intuitive thinking。**3 周后**发布 **clairic**（extraction model）：同样是 System One 范式，专攻「真实世界不是完美 typed JSON」的问题——邮件、推文、Slack 消息、图片等非结构化输入进来，它 extract / compute / estimate / forecast 出值，返回**完美 typed 的 JSON** 供 agent 直接消费。典型 pipeline：**clairic 读非结构化文本 → clef 决定怎么处理 → 必要时才交给 LLM**。neolab 论点的收束：**「Being a neolab means that we can create what we are missing」**——当缺的那块拼图面临闭源或监管风险时，平台可以自己发明它，而不必受制于人。

**Live demo：CI triage agent 的 System One 改造。** 场景是 agent 排查挂掉的 CI build，**40 个工具**可用，跑在 Durable Objects 上。**传统做法**是 LLM ↔ tool call 循环（demo 里用 GLM 5.3），**5–6 个来回**，**每次都携带全部 40 个工具定义**，同样的输入反复送进 LLM，context 爆炸。**System One 增强版**：**clef flash 先剪枝工具列表（40 → 10）**；**clairic 不做长推理直接抽出 PR number**；用普通代码编排执行 API calls；**clairic 再从 300–600 行日志里精确定位错误消息和受影响的代码行**（而不是把日志全部粘给 LLM）；最后**只用一次** LLM call 做真正的决策与行动。离线跑的数字：**9.2s vs 17.2s（近 2 倍快）、LLM calls 从 6 降到 1、tokens 从 40k 降到 1.8k（省 94%）**，最终答案质量不变；成本方面官方只说 "Less expensive"、**未给出具体百分比**。Michelle 强调这不是取代 LLM，而是 augment——省下的时间和算力留给更重要的任务，还能支撑更高并发。其他用例：router（决策路由）、fraud/spam/phishing 判定、抽取网页与 support ticket 数据。

**收尾：onwards。** 结尾把「backwards / forwards」收束为「**onwards**」：这个行业 things change on a whim，假设错了就 pivot 去托管大模型，东风来了就 pivot 成 neolab——**比向后复盘更重要的是保持 reactive**。

## 二、增量一：工具剪枝的账——token、计算量，和「端到端只快 1.87 倍」

```python
"""工具剪枝与轮数削减的账：token、计算量、以及「端到端只快 1.87 倍」的含义。

数字取自我的精读笔记：CI triage agent 有 **40 个工具**；传统做法是 LLM 与 tool call 循环（demo 用 GLM 5.3），
**5-6 个来回**，**每次都携带全部 40 个工具定义**；System One 增强版先用 clef flash 把工具列表剪枝
**40 -> 10**，最后**只做一次** LLM call；离线数字 **9.2s vs 17.2s**、LLM calls **6 -> 1**、
tokens **40k -> 1.8k**（省 **94%**）。
只依赖标准库；输出确定性。全部用 f-string。
"""
TOOLS_OLD = 40          # 传统：每轮携带全部工具定义（讲者给）
TOOLS_NEW = 10          # clef flash 剪枝后（讲者给）
ROUNDS_OLD = 6          # 传统往返轮次（官方稿两处口径：5-6）
ROUNDS_NEW = 1          # System One：只做一次 LLM call（讲者给）
TOK_OLD = 40_000        # 传统 tokens（讲者给）
TOK_NEW = 1_800         # System One tokens（讲者给）
T_BEFORE = 17.2         # 传统端到端秒（讲者给）
T_AFTER = 9.2           # 改造后端到端秒（讲者给）

tok_per_tool = TOK_OLD / (ROUNDS_OLD * TOOLS_OLD)
print("一、先从实测反推「每个工具定义多少 token」")
print(f"   {TOK_OLD:,} / {ROUNDS_OLD} 轮 / {TOOLS_OLD} 工具 = **{tok_per_tool:.0f} token/工具**（反推）")
print(f"   剪枝后校验：{ROUNDS_NEW} 轮 x {TOOLS_NEW} 工具 x {tok_per_tool:.0f} = "
      f"**{ROUNDS_NEW * TOOLS_NEW * tok_per_tool:.0f} token**（实测 {TOK_NEW:,}）-> 同一量级，模型自洽")
print()
print("二、两个乘数：工具数量与往返轮数")
print(f"   工具数 {TOOLS_OLD} -> {TOOLS_NEW}：**{TOOLS_OLD / TOOLS_NEW:.0f} 倍**")
print(f"   轮次数 {ROUNDS_OLD} -> {ROUNDS_NEW}：**{ROUNDS_OLD / ROUNDS_NEW:.0f} 倍**")
print(f"   合计 **{TOOLS_OLD / TOOLS_NEW * ROUNDS_OLD / ROUNDS_NEW:.0f} 倍**；"
      f"实测 token {TOK_OLD / TOK_NEW:.1f} 倍 -> 两套口径吻合")
print()
print("   => 判据：**「context 爆炸」的主因不是回答长，是「每一轮都重复携带工具定义」**——")
print("      token 账上是「工具数 x 轮数」两个乘数相乘，所以两边都要砍，砍一边只有平方根收益。")
print()
print("三、计算量按输入长度平方算，差距比 token 账更大")
OUT_PER_ROUND = 500     # 每轮新增输出 token（估）
def total_in(tokens):
    lens = [tokens + i * OUT_PER_ROUND for i in range(ROUNDS_OLD)]
    return lens
lens_old = total_in(TOOLS_OLD * tok_per_tool)
lens_new = [TOOLS_NEW * tok_per_tool]
cost_old = sum(l * l for l in lens_old)
cost_new = sum(l * l for l in lens_new)
for i, l in enumerate(lens_old, 1):
    print(f"   传统第 {i} 轮输入 {l:>8,.0f} token")
print(f"   改造后唯一一次输入 {lens_new[0]:,.0f} token")
print(f"   -> 计算量（按输入长度平方）：**{cost_old / 1e6:,.0f}M vs {cost_new / 1e6:.1f}M -> 差 {cost_old / cost_new:.0f} 倍**")
print()
print("   => 判据：**「context 爆炸」在计算量上是二次方的，在 token 账上是线性的**——")
print("      所以「少带工具」对延迟的收益，比从 token 数看起来更大。")
print()
print("四、但端到端只快了 1.87 倍——反推出 LLM 只占总时延的一部分")
speedup = T_BEFORE / T_AFTER
saved = T_BEFORE - T_AFTER
p = saved / (1 - 1 / (cost_old / cost_new))
print(f"   端到端 {T_BEFORE} 秒 -> {T_AFTER} 秒，快 **{speedup:.2f} 倍**，省 {saved:.1f} 秒")
ratio = cost_old / cost_new
print(f"   若计算量优势 {ratio:.0f} 倍全部兑现，设 LLM 占原时延 p：")
print(f"      {T_BEFORE} - p + p/{ratio:.0f} = {T_AFTER}  ->  p = **{p:.1f} 秒**")
print(f"   => 即 LLM 部分约占总时延 **{p / T_BEFORE:.0%}**，另外 **{1 - p / T_BEFORE:.0%}** 在工具执行、"
      f"Durable Objects 唤醒与 IO 上")
print(f"   => 判据：**优化 LLM 之前，先量它占总时延的份额**——")
print(f"      计算量优化 {ratio:.0f} 倍，端到端只快 {speedup:.2f} 倍，"
      f"差额全在「非 LLM 部分占多数」上。")
```

输出：

```text
一、先从实测反推「每个工具定义多少 token」
   40,000 / 6 轮 / 40 工具 = **167 token/工具**（反推）
   剪枝后校验：1 轮 x 10 工具 x 167 = **1667 token**（实测 1,800）-> 同一量级，模型自洽

二、两个乘数：工具数量与往返轮数
   工具数 40 -> 10：**4 倍**
   轮次数 6 -> 1：**6 倍**
   合计 **24 倍**；实测 token 22.2 倍 -> 两套口径吻合

   => 判据：**「context 爆炸」的主因不是回答长，是「每一轮都重复携带工具定义」**——
      token 账上是「工具数 x 轮数」两个乘数相乘，所以两边都要砍，砍一边只有平方根收益。

三、计算量按输入长度平方算，差距比 token 账更大
   传统第 1 轮输入    6,667 token
   传统第 2 轮输入    7,167 token
   传统第 3 轮输入    7,667 token
   传统第 4 轮输入    8,167 token
   传统第 5 轮输入    8,667 token
   传统第 6 轮输入    9,167 token
   改造后唯一一次输入 1,667 token
   -> 计算量（按输入长度平方）：**380M vs 2.8M -> 差 137 倍**

   => 判据：**「context 爆炸」在计算量上是二次方的，在 token 账上是线性的**——
      所以「少带工具」对延迟的收益，比从 token 数看起来更大。

四、但端到端只快了 1.87 倍——反推出 LLM 只占总时延的一部分
   端到端 17.2 秒 -> 9.2 秒，快 **1.87 倍**，省 8.0 秒
   若计算量优势 137 倍全部兑现，设 LLM 占原时延 p：
      17.2 - p + p/137 = 9.2  ->  p = **8.1 秒**
   => 即 LLM 部分约占总时延 **47%**，另外 **53%** 在工具执行、Durable Objects 唤醒与 IO 上
   => 判据：**优化 LLM 之前，先量它占总时延的份额**——
      计算量优化 137 倍，端到端只快 1.87 倍，差额全在「非 LLM 部分占多数」上。
```

四处结论：

**第一，先从实测反推「每个工具定义多少 token」：167。** 40,000 ÷ 6 轮 ÷ 40 工具。**用它做校验**：剪枝后 1 轮 × 10 工具 × 167 = **1,667 token**，而实测 1,800——**同一量级，模型自洽**（这说明「每轮重复携带全部工具定义」确实是 token 账的主因）。

**第二，两个乘数相乘：工具数 4 倍 × 轮次 6 倍 = 24 倍**，而实测 token 是 **22.2 倍**，两套口径吻合。**判据：「context 爆炸」的主因不是回答长，是每一轮都重复携带工具定义**——token 账上是「工具数 × 轮数」两个乘数，**两边都要砍，砍一边只有平方根收益**。

**第三，计算量按输入长度平方算，差距比 token 账更大：137 倍。** 传统 6 轮的输入从 6,667 涨到 9,167 token（六轮各自叠加上一轮输出，估 500 token/轮），平方和 **380M**；改造后唯一一次 1,667 token，**2.8M**。**判据：「context 爆炸」在计算量上是二次方的、在 token 账上是线性的**——所以「少带工具」对延迟的收益比从 token 数看起来更大。

**第四，但端到端只快了 1.87 倍——这反而能反推出瓶颈在哪。** 17.2 秒 → 9.2 秒，省 8.0 秒；若 137 倍的计算量优势全部兑现，设 LLM 占原时延 p：**17.2 − p + p/137 = 9.2 → p = 8.1 秒**，即 **LLM 部分约占总时延 47%，另外 53% 在工具执行、Durable Objects 唤醒与 IO 上**。**判据：优化 LLM 之前，先量它占总时延的份额**——计算量优化 137 倍，端到端只快 1.87 倍，差额全在「非 LLM 部分占多数」上。

## 三、增量二：「一次 forward pass」的账

```python
"""「一次 forward pass」的账：调用次数与注意力总量，以及它为什么只适合「答案空间小」的任务。

数字取自我的精读笔记：Jev 的 **System One** 模型概念——对比 autoregressive LLM（逐 token 生成、
**计算量随序列长度二次方增长**、慢且贵），System One 只做**一次 forward pass** 就产出**可用于决策的结果**；
clef 是 decision model、clairic 是 extraction model（都返回结构化结果：选哪个工具、true/false、PR number、
typed JSON）。官方稿的校正：「scales quadratically」指**计算量随序列长度二次方增长**（自回归解码的代价），
不是「扩展能力」。
只依赖标准库；输出确定性。全部用 f-string。
"""
N_TOKENS = 500         # 一次生成的输出长度（估）

print("一、调用次数的差")
print(f"   自回归：逐 token 生成 {N_TOKENS} 个 token -> **{N_TOKENS} 次** forward pass（每步只前进 1 个 token）")
print(f"   System One：**1 次** forward pass 产出全部结果")
print(f"   -> 调用次数差 **{N_TOKENS} 倍**")
print()
print("二、注意力总量：自回归要反复重算前缀")
units_old = N_TOKENS * (N_TOKENS + 1) / 2
print(f"   第 i 步都要对前 i 个 token 做 attention -> 总计 1+2+...+{N_TOKENS} = **{units_old:,.0f}**（token-平方单位）")
print(f"   System One：一次算完 -> **{N_TOKENS:,}**")
print(f"   -> 差 **{units_old / N_TOKENS:.0f} 倍**（= (N+1)/2，N=500 时 {N_TOKENS + 1} / 2）")
print()
print("   => 判据：**「一次 forward pass」的收益 = O(N) 的调用次数减少 + O(N²) 的注意力减少**；")
print("      N 越大，两项都越值钱——所以这不是「小优化」，是量级差。")
print()
print("三、但它只适合「答案空间小」的任务")
cases = [("决策：选哪个工具", 8), ("判定：欺诈/垃圾/钓鱼", 2), ("抽取：PR 号", 1),
         ("抽取：typed JSON 字段", 20), ("生成：一段 500 token 散文", 10000)]
print(f"   {'任务':<26}{'可选答案数(估)':>16}{'一次 forward pass 够吗':>26}")
for name, space in cases:
    ok = "够（离散、可直接消费）" if space <= 1000 else "不够（需要逐步生成过程）"
    print(f"   {name:<26}{space:>16,}{ok:>26}")
print()
print("   => 判据：**判据不是「任务简不简单」，是「答案空间小不小」**——")
print("      clef（决策）与 clairic（抽取）都是 System One，因为它们的答案是离散、结构化、可直接消费的；")
print("      写作类任务需要保留「逐 token 的过程」，一次 forward pass 出不来。")
print()
print("四、这也解释了它们为什么能与 LLM tandem 而不是替代 LLM")
print("   官方 pipeline：clairic 读非结构化文本 -> clef 决定怎么处理 -> 必要时才交给 LLM")
print(f"   => 判据：**把「答案空间大」的那部分留给 LLM、把「答案空间小」的那部分前置**，")
print("      两者的总账才划算——替代是错的分工，tandem 才是。")
```

输出：

```text
一、调用次数的差
   自回归：逐 token 生成 500 个 token -> **500 次** forward pass（每步只前进 1 个 token）
   System One：**1 次** forward pass 产出全部结果
   -> 调用次数差 **500 倍**

二、注意力总量：自回归要反复重算前缀
   第 i 步都要对前 i 个 token 做 attention -> 总计 1+2+...+500 = **125,250**（token-平方单位）
   System One：一次算完 -> **500**
   -> 差 **250 倍**（= (N+1)/2，N=500 时 501 / 2）

   => 判据：**「一次 forward pass」的收益 = O(N) 的调用次数减少 + O(N²) 的注意力减少**；
      N 越大，两项都越值钱——所以这不是「小优化」，是量级差。

三、但它只适合「答案空间小」的任务
   任务                                可选答案数(估)        一次 forward pass 够吗
   决策：选哪个工具                                 8               够（离散、可直接消费）
   判定：欺诈/垃圾/钓鱼                              2               够（离散、可直接消费）
   抽取：PR 号                                  1               够（离散、可直接消费）
   抽取：typed JSON 字段                        20               够（离散、可直接消费）
   生成：一段 500 token 散文                  10,000              不够（需要逐步生成过程）

   => 判据：**判据不是「任务简不简单」，是「答案空间小不小」**——
      clef（决策）与 clairic（抽取）都是 System One，因为它们的答案是离散、结构化、可直接消费的；
      写作类任务需要保留「逐 token 的过程」，一次 forward pass 出不来。

四、这也解释了它们为什么能与 LLM tandem 而不是替代 LLM
   官方 pipeline：clairic 读非结构化文本 -> clef 决定怎么处理 -> 必要时才交给 LLM
   => 判据：**把「答案空间大」的那部分留给 LLM、把「答案空间小」的那部分前置**，
      两者的总账才划算——替代是错的分工，tandem 才是。
```

四处结论：

**第一，调用次数差 500 倍。** 自回归逐 token 生成 500 个 token = **500 次** forward pass（每步只前进 1 个 token）；System One = **1 次**。

**第二，注意力总量差 250 倍。** 自回归第 i 步都要对前 i 个 token 做 attention，总计 1+2+…+500 = **125,250**（token-平方单位）；System One 一次算完 = **500**。**判据：「一次 forward pass」的收益 = O(N) 的调用次数减少 + O(N²) 的注意力减少**——N 越大两项都越值钱，**这不是「小优化」，是量级差**。

**第三，但它只适合「答案空间小」的任务。** 决策（选哪个工具，可选约 8 个）、判定（欺诈/垃圾/钓鱼，2 个）、抽取（PR 号，1 个；typed JSON 字段，约 20 个）——**一次 forward pass 够**；而生成一段 500 token 的散文（约 10,000 种可能）**不够**，因为需要保留逐 token 的过程。**判据：判据不是「任务简不简单」，是「答案空间小不小」**——这正是 clef（决策）与 clairic（抽取）都是 System One 的原因。

**第四，这也解释了它们为什么与 LLM tandem 而不是替代 LLM。** 官方 pipeline 是「clairic 读非结构化文本 → clef 决定怎么处理 → 必要时才交给 LLM」。**判据：把「答案空间大」的那部分留给 LLM、把「答案空间小」的那部分前置，总账才划算**——替代是错的分工，tandem 才是。

## 四、增量三：pivot 的时钟

```python
"""neolab 的 pivot 节奏：信号到启动 3 天，启动到上线 3 周。

数字取自我的精读笔记：**9 月 15 日** TypeSafe 发布 Jev 并提出 System One；**9 月 18 日**（3 天后）
Cloudflare 开始实验；内部用**一周** deliberation 决定是否进入 neolab；某个**周五晚上**拍板
「let's just go for it」；**用一个周末 48 小时训出模型**，下一周发布 —— 这就是 clef；
**3 周后**发布 clairic；**三周内共发 4 个模型**。官方补充的哲学落点：「你无法预测风从哪里来、
又会如何变化」——所以必须极度 reactive。
只依赖标准库；输出确定性。全部用 f-string。
"""
DAYS_TO_START = 3       # Jev 发布 -> 开始实验（讲者给）
DAYS_DELIBERATE = 7     # 内部 deliberation（讲者给）
DAYS_TRAIN = 2          # 一个周末 48 小时训模型（讲者给）
DAYS_PUBLISH = 7        # 训练后下一周发布（讲者给）
DAYS_CLAIRIC = 21       # clef -> clairic（讲者给）
MODELS_IN_3W = 4        # 三周内共发 4 个模型（讲者给）

start_to_ship = DAYS_DELIBERATE + DAYS_TRAIN + DAYS_PUBLISH
print("一、把时间轴拆成四段")
print(f"   信号 -> 启动：**{DAYS_TO_START} 天**（9/15 发布 Jev，9/18 开始实验）")
print(f"   启动 -> 上线：deliberation {DAYS_DELIBERATE} 天 + 训练 {DAYS_TRAIN} 天 + 发布 {DAYS_PUBLISH} 天 "
      f"= **{start_to_ship} 天**")
print(f"   => 从「信号出现」到「自有模型上线」共 **{DAYS_TO_START + start_to_ship} 天（约 {((DAYS_TO_START + start_to_ship) / 7):.1f} 周）**")
print(f"   之后 clef -> clairic 再 **{DAYS_CLAIRIC} 天**；三周内共 **{MODELS_IN_3W} 个模型**")
print()
print("二、决策耗掉了三分之一的时间")
share = DAYS_DELIBERATE / start_to_ship
print(f"   deliberation 占「启动到上线」的 **{share:.0%}**（{DAYS_DELIBERATE} / {start_to_ship} 天）")
print(f"   而训练只占 **{DAYS_TRAIN / start_to_ship:.0%}**（{DAYS_TRAIN} 天）")
print(f"   => 判据：**训练比决策快 {DAYS_DELIBERATE / DAYS_TRAIN:.1f} 倍**（一周想清楚 vs 一个周末训完）——")
print("      在「风从哪来不可预测」的环境里，**不可逆的决定也要有硬上限**；")
print("      这一周是上限，不是「想清楚」的理想值。")
print()
print("三、真正贵的不是训练，是「从信号到启动」的 3 天")
print("   Jev 的发布是**外部给的信号、不可预约**，但从信号到动手要等 3 天。")
print(f"   若把上线从 {start_to_ship} 天压到 7 天，在 Jev 之后能多拿 "
      f"**{start_to_ship - 7} 天**独占期")
print(f"   而 clairic 还要再等 {DAYS_CLAIRIC} 天 -> 整条追赶线是 "
      f"**{DAYS_TO_START + start_to_ship + DAYS_CLAIRIC} 天**")
print(f"   早 {start_to_ship - 7} 天 = 整条追赶线的 **{(start_to_ship - 7) / (DAYS_TO_START + start_to_ship + DAYS_CLAIRIC):.0%}**")
print()
print("   => 判据：**要快，先让「启动」变便宜**（预置实验环境、备好训练与评测 pipeline），")
print("      而不是指望「做」本身变快——训练已经只要一个周末了，")
print("      **瓶颈在「要不要做」的 7 天和「从决定到动手」的 3 天上**。")
```

输出：

```text
一、把时间轴拆成四段
   信号 -> 启动：**3 天**（9/15 发布 Jev，9/18 开始实验）
   启动 -> 上线：deliberation 7 天 + 训练 2 天 + 发布 7 天 = **16 天**
   => 从「信号出现」到「自有模型上线」共 **19 天（约 2.7 周）**
   之后 clef -> clairic 再 **21 天**；三周内共 **4 个模型**

二、决策耗掉了三分之一的时间
   deliberation 占「启动到上线」的 **44%**（7 / 16 天）
   而训练只占 **12%**（2 天）
   => 判据：**训练比决策快 3.5 倍**（一周想清楚 vs 一个周末训完）——
      在「风从哪来不可预测」的环境里，**不可逆的决定也要有硬上限**；
      这一周是上限，不是「想清楚」的理想值。

三、真正贵的不是训练，是「从信号到启动」的 3 天
   Jev 的发布是**外部给的信号、不可预约**，但从信号到动手要等 3 天。
   若把上线从 16 天压到 7 天，在 Jev 之后能多拿 **9 天**独占期
   而 clairic 还要再等 21 天 -> 整条追赶线是 **40 天**
   早 9 天 = 整条追赶线的 **22%**

   => 判据：**要快，先让「启动」变便宜**（预置实验环境、备好训练与评测 pipeline），
      而不是指望「做」本身变快——训练已经只要一个周末了，
      **瓶颈在「要不要做」的 7 天和「从决定到动手」的 3 天上**。
```

三处结论：

**第一，把时间轴拆成四段：信号 → 启动 3 天，启动 → 上线 16 天（deliberation 7 + 训练 2 + 发布 7），合计 19 天（约 2.7 周）**，之后 clef → clairic 再 **21 天**，三周内共 **4 个模型**。

**第二，决策耗掉了 44% 的时间，训练只占 12%。** **判据：训练比决策快 3.5 倍**（一周想清楚 vs 一个周末训完）——在「风从哪来不可预测」的环境里，**不可逆的决定也要有硬上限**；这一周是上限，不是「想清楚」的理想值。

**第三，真正贵的不是训练，是那 3 天。** Jev 的发布是**外部给的信号、不可预约**，但从信号到动手要等 3 天。若把上线从 16 天压到 7 天，就能在 Jev 之后多拿 **9 天**独占期；而整条追赶线（信号到上线 + clef→clairic）是 **40 天**，早 9 天 = 整条线的 **22%**。**判据：要快，先让「启动」变便宜**（预置实验环境、备好训练与评测 pipeline），而不是指望「做」本身变快——**训练已经只要一个周末了，瓶颈在「要不要做」的 7 天和「从决定到动手」的 3 天上**。

## 五、把三个模型套回本章（判据清单）

1. **每个工具定义约 167 token**（从 40k ÷ 6 ÷ 40 反推；剪枝后校验 1,667 ≈ 实测 1,800）。
2. **工具数 4 倍 × 轮次 6 倍 = 24 倍**，实测 token **22.2 倍** → **两个乘数都要砍**。
3. **计算量按输入长度平方算：差 137 倍** → **二次方的部分比 token 账更值钱**。
4. **端到端只快 1.87 倍 → LLM 只占总时延 47%，其余 53% 在工具/IO/调度** → **优化前先量份额**。
5. **一次 forward pass vs 500 次：调用差 500 倍、注意力差 250 倍**。
6. **适用判据是「答案空间小不小」**，不是「任务简不简单」→ **decision/extraction 适合，generation 不适合**。
7. **分工是 tandem 不是替代**：「答案空间大」的留给 LLM。
8. **pivot 时钟：信号→启动 3 天、启动→上线 16 天（deliberation 占 44%、训练占 12%）**。
9. **要快先让「启动」变便宜**——早 9 天 = 整条追赶线的 **22%**。

## 六、这一章不重复已发的内容

- **告警扇出、公平排队与自证比例**：见《[平台侧的三笔账](/blog/agent-platform-alert-fanout-fair-queue-proof-coverage-computed/)》——那篇讲**生产平台的物理约束**（容量、排队、去重）；本文讲**单个 agent 的调用形态**（工具列表、往返轮次），是同一侧问题的微观版本。
- **部署节奏、机器快照与历史存储**：见《[运行时三笔账](/blog/agent-runtime-deploy-checkpoint-cow-trajectory-compaction-computed/)》——那篇讲**agent 运行时需要什么机器与历史**；本文讲**跑在那台机器上的模型调用该长什么样**，两者正好对得上：demo 里的 agent 跑在 Durable Objects 上，用 storage 原语读写数据。
- **能力窗口、能力代理与迭代算术**：见《[三拐点三笔账](/blog/three-inflections-window-felonybench-vibe-iteration-computed/)》——那篇讲**行业时间轴**；本文讲**一个平台自己的时钟**，并且两篇的判据是同一件事的两面：**响应速度要以「独占期」计**。

## 七、这三个模型判不了什么

- **「每个工具定义 167 token」是我从 40k ÷ 6 ÷ 40 反推的**，讲者没给；它能自洽（剪枝后预测 1,667 vs 实测 1,800）是因为两个数来自同一次实测，**不是独立验证**。若真实工具定义大小差 2 倍，模型的绝对数字会变，但「工具数 × 轮数」这个结构不变。
- **每轮新增输出 500 token 是我设的**，它只影响传统路径下各轮输入长度的分布（6,667 → 9,167）；即使设成 100 或 2000，137 倍这个量级结论也不变（因为主导项是工具定义本身）。
- **「LLM 占原时延 47%」是反推值**，前提是「137 倍计算量优势完全兑现、且 LLM 部分的耗时与计算量成正比」。真实的 LLM 延迟里有 KV cache 命中、批处理排队、网络等非正比成分，所以 **47% 是个上界式的估计**；真实值可能更低（那 53% 里的工具执行时间占比更大）。**这个反推只用来提醒「别只优化 LLM」，不应当成精确画像**。
- **B 的 500 token 输出长度是我设的**，N 越大「一次 forward pass」的相对优势越大（N=100 时注意力只差 50 倍）；而**答案空间的取值（8/2/1/20/10,000）全是我估的**，讲者只说这些任务的答案是结构化、可直接消费的。
- **C 的「发布 7 天」是我按「下一周发布」折算的**；官方只说「用一个周末 48 小时训出模型，下一周发布」。**19 天这个总账对「发布 7 天」这个假设敏感**：若发布只要 3 天，总账是 15 天、deliberation 占比升到 47%。
- **第二篇没有算模型质量**：一次 forward pass 的结果与自回归 500 token 的结果**是否等价**，讲者只说 demo 里「最终答案质量不变」——那是一次具体任务的对比，不是分布上的等价性证明。**System One 的适用边界因此比我的模型显示的更窄**：答案空间小是必要条件，充分性没被证明。
- **第一篇没有算成本**：官方只说 "Less expensive"、**未给百分比**（笔记里那个 72% 在官方稿中无对应，我不用它）。**token 少 94% 不等于成本少 94%**——单价的差异与固定成本都没在数据里。
- **整篇没有算「edge 假设」这条线的账**：模型从 7B 到 3T、Workers AI 首发小模型、2026 年 3 月转向托管万亿参数模型——这些是**位置**的调整，本文算的是**调用形态**的账，两者没有量化关系。

## FAQ（八、常见问题）

**把 LLM 调用从 6 次砍到 1 次，端到端快了多少？** 离线跑的数字是 **9.2s vs 17.2s**，**近 2 倍**（1.87 倍）；tokens 从 **40k 降到 1.8k（省 94%）**。**判据：token 账与端到端账不是一回事**——按输入长度平方算计算量差 **137 倍**，端到端却只快 1.87 倍。

**那慢的到底在哪？** 按上面那个反推：**LLM 部分约占总时延 47%，另外 53% 在工具执行、Durable Objects 唤醒与 IO 上**。**判据：优化 LLM 之前先量它占总时延的份额**——否则你会把力气花在只占一半的环节上。

**剪枝工具为什么收益这么大？** 因为「每轮都重复携带全部工具定义」。反推每个工具定义约 **167 token**：40,000 ÷ 6 轮 ÷ 40 工具 = 167；剪到 10 个工具后预测 1,667 token，而实测 1,800——**模型自洽**。**判据：token 账是「工具数 × 轮数」两个乘数相乘，砍一边只有平方根收益，所以两边一起砍。**

**「一次 forward pass」到底快在哪？** 两处：**调用次数**从 500 次（逐 token）降到 1 次；**注意力总量**从 1+2+…+500 = 125,250 降到 500——**差 250 倍**。**判据：O(N) 的调用减少 + O(N²) 的注意力减少，N 越大越值钱。**

**什么任务适合 System One？** **判据不是「任务简不简单」，是「答案空间小不小」**：选工具（可选约 8 个）、判欺诈（2 个）、抽 PR 号（1 个）、抽 typed JSON 字段（约 20 个）——一次 forward pass 就够；而写一段 500 token 的散文（约 10,000 种可能）需要保留逐 token 的过程，**一次 forward pass 出不来**。**判据：这也是它与 LLM 是 tandem 而不是替代的原因。**

**Cloudflare 为什么要自己训模型？** 直接动因是 **Jev 闭源**（官方原话 "But Jev was close source"），无法托管到自家基础设施上；更根本的理由是 neolab 的定义性能力——「**我们不受限于此**：如果因为闭源或监管风险缺某个模型，我们可以自己创造」。**判据：平台自主权的价值，体现在「缺的那块拼图能不能自己补」。**

**从「决定入场」到「自有模型上线」花了多久？** 按官方时间点拆：**信号到启动 3 天**（9/15 TypeSafe 发布 Jev，9/18 开始实验）+ **启动到上线 16 天**（deliberation 7 天 + 周末训练 2 天 + 下一周发布 7 天）= **19 天（约 2.7 周）**；之后 clef → clairic 再 **21 天**，**三周内共 4 个模型**。**判据：deliberation 占 44%、训练只占 12%——不可逆的决定也要有硬上限。**

**为什么说「万事俱备，只欠东风」？** 官方英文只写 "which means **everything is ready here, all that's missing**"；「只欠东风」是据官方中文稿「东风来了」还原的**意译**。它的落点在后半句：**「你无法预测风从哪里来、又会如何变化」**——所以只能保持 reactive（讲者收尾用的词是 **onwards**）。**判据：不可预测性 + 快速反应，这正是 3 天启动、3 周上线的节奏来源。**

**成本降了多少？** 官方稿**只说 "Less expensive"**，并给出 "about **94% less tokens**"；笔记里那个「成本低 72%」在官方稿中**没有对应**，属待核项，本文不引用。**判据：token 少 94% 不等于成本少 94%。**

## 出处

- 源（我的精读笔记，已按官方稿逐条校订）：`02-课程体系/AIE-Code-Summit-2026/02-System-One-模型/Michelle Chen - cloudflare is a neolab.md`。
- 演讲：AIE Code Summit 2026 Day 1 · Mainstage《cloudflare is a neolab》，讲者 Michelle Chen（Cloudflare）。官方录屏本场区间 00:15:03–00:34:53；笔记正文的 `[0:40:56]` 一类标记是**直播回放全局时间**，两者相差约 **+26 分钟**，不可混用。官方议程见 [ai.engineer/code/2026](https://ai.engineer/code/2026/schedule)。官方 Day 1 中英对照演讲稿随大会发放；本文按导读式处理，不引用官方译稿原文、不搬附件图。
- 官方稿的修正（**「生日周前三周」而非「ChatGPT 后三周」**、**TypeSafe**、**「scales quadratically」指计算量随长度二次方增长**、金句重点在**网络延迟重新变重要**、**「只欠东风」是意译**、**「成本低 72%」无官方依据**、日志为 **300–600 行**区间）与官方补充（**Anthropic 上周也用了同一句 Kierkegaard**、第二个引言落在**不可预测性 + reactive**、**Jev 闭源**、neolab 的定义性能力、demo 的**工作日高峰**因素、**LLM 调用次数的两处官方口径**）已在正文说明。
- 官方另给出 Cloudflare 发布 Clairic 的官方博客（extraction model）：<https://blog.cloudflare.com/clairic-extraction-model/>。
- 本文三个脚本为自写增量，仅依赖 Python 标准库，在 Python 3.14.9 上实跑通过，输出与正文结果块逐行一致（三段计算均不含随机数，两次运行输出一致）。
