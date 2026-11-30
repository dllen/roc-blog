---
title: "运行时三笔账：部署、fork 与历史"
date: "2026-11-28"
description: "读完 AIE 2026 那场 Lovable 演讲的精读笔记后，补三个可跑模型：每天 700 次部署意味着 10 小时任务被打断 292 次；CoW 加 Rust 重写让 100 个并行环境省 130 倍内存；「存 log 不存 prompt」渲染只要 12 毫秒，compaction 压掉 93.6% 历史。"
tldr: "从我读完的 AIE 2026《What it takes to set intelligence free》精读笔记出发，补三个可跑的模型：每天 **700 次部署**（约每 2 分钟一次）意味着 10 小时的任务要被打断 **292 次**，而 checkpoint 的时间成本只有 **0.38%**；CoW + Rust 重写让 100 个并行环境的内存从 **50 GB 降到 0.38 GB（130 倍）**、preview 14 秒→3 秒乘上每任务轮数后是**每任务省 18 分钟**；以及「存 log 不存 prompt」——渲染只要 **12 毫秒**（比首 token 快 42 倍），但 compaction 会把历史**压掉 93.6%**。"
keywords: ["agent runtime", "checkpoint", "copy-on-write", "trajectory", "compaction"]
taxonomies:
  tags: ["AI工程", "平台工程", "技术深度", "大会笔记"]
---

**运行时三笔账**要算清的是：agent runtime 要跑得住长任务，得同时满足三件事——进程能随时被部署打断、机器能便宜地 fork 出上百个副本、历史能换模型重放。我读完 AIE Code Summit 2026 那场《What it takes to set intelligence free》之后，最想验证的是它那句「**架构复杂度必须匹配当下的模型能力**」背后的工程账——能不能算出来。这篇把它算出来。

## 口径说明

- 源是我自己的精读笔记 `02-课程体系/AIE-Code-Summit-2026/04-综合与展望/Fabian Hedin - What it takes to set intelligence free.md`（约 9,630 字，已按官方 Day 1 中英对照演讲稿校订）。官方稿是**中英对照全文**，本文按**导读式**处理：**不引用译文原文、不搬附件图**。
- **官方稿的修正（我的笔记里有逐条记录）**：① **「每秒处理十亿级 token」是单位误记**——官方原文为 "running them in production over **a billion tokens per minute**"，即**每分钟**十亿级 token；② 金句 4 的官方原文是 "we can spawn them **outright**"（完整句为 "unlike it, we cannot merge agent trajectories, but we can spawn them outright"）；③ 官方稿里 `Vite` 被自动字幕转写成 "V / vit"，已在校勘处确认；④ **收尾并未被截断**——官方稿结尾完整，包含 "these computers, we can spawn up with each agent and we can have multiple agents use one computer" 与试用邀请，既有笔记「字幕在『these computers,』处截断」的评注与官方稿冲突，已删除；⑤ **官方摘要与官方稿的「概要」是两段不同文本**（前者来自 talk 页、后者是中文概述），引用时需注明出处。
- **数字全部核对一致，无需改动**：**700 次/天**的部署频率（约每两分钟一次）、**156 个 event** 的滑块回放、golden checkpoint 拷贝约 **230 毫秒**、Vite 改写后 preview 从 **14 秒降到 3 秒**、内存占用减少 **6.5 倍**、单 sandbox 数百 MB 内存、agent 单次上限从 **30 分钟**放宽到 **10 小时以上**。
- **官方补充的要点**：① agent 可以「**多台 agent 共用同一台 computer**」，不只是「一台 agent 一台 computer」；② 官方点明 fork trajectory 的原因是「**分叉语义清楚、合并语义不清**」，因此只 spawn 不 merge；③ 外环验证的一个具体机制是**自动 A/B 测试**——改一段文案再观察转化率是否提升；④ 进程与历史解耦的另一个动机是**安全漏洞**："it might also be like a **security vulnerability in the Linux kernel**"，需要紧急更新部署；⑤ 内存流式加载还顺带省掉了「冷对象存储 → 磁盘 → VM 内存」的**整段**启动延迟。
- **我为了建模补的**（每轮时长、任务空闲占比、单 sandbox 内存、分支写入比例、event 平均 token、上下文窗口、摘要长度、渲染吞吐、首 token 延迟）都标为「估」。
- 三个脚本只依赖 Python 标准库；输出为实跑结果，逐行可复现（无随机数，两次运行输出一致）。
- **撞题与边界**：本系列已发《[可分支的三笔账](/blog/branchable-infra-cow-parallel-tail-latency-computed/)》（分支、隔离与尾部时间）、《[平台侧的三笔账](/blog/agent-platform-alert-fanout-fair-queue-proof-coverage-computed/)》（告警扇出、公平排队与自证比例）、《[递归改进的三笔账](/blog/recursive-self-improvement-cadence-buckets-verifiable-loop-computed/)》（循环节奏、失败分桶与可验证性）。那三篇讲**平台侧与流程侧**；本文讲**agent 自己跑起来需要什么样的运行时**——消息入口、历史存储、机器快照、验证闭环。

## 一、讲者的骨架：让智能自由，需要三根柱子

**开场：一家差点因为「太早相信 agent」而死掉的公司。** Hedin 说自己对 agent 的感情「有点复杂」：2023 年公司判断 agent 是未来，于是提前按 agent 的形态做产品，结果**差点失败**。这个判断**对了一半**——agent 确实是未来，但错在「现在」：**GPT-4 时代的智能撑不起复杂的 agentic 系统**。

**两次架构回摆。** 2023 年第一版产品叫 GPT Engineer，UI 与今天几乎一样（chat + preview），但 AI 部分极简：**一条用户消息对应一次 LLM 调用**，prompt 进、response 出，只能做单页应用。随后他们预判「智能会持续进化」，于是提前建了一套**精致的 agentic framework**：一个主 agent 与用户对话，派生 implementation agent、front-end agent、backend agent，各带专长、互相发消息。当时有论文背书，看起来「很美」，实际**完全不 work，只让产品变差**。所幸在烧完钱之前，2024 年底他们退回简单系统：几个小模型做知识检索，一个主模型在同一条消息里既回复用户又写代码——响应快、可靠，用户愿意持续迭代。如今「**We're so back**」，agent 重新上线，在生产中跑到**每分钟十亿级 token**。**这段回摆是本讲最诚实的部分：架构复杂度必须匹配当下的模型能力**——同一套多 agent 设计，2023 年是负债，2026 年才成为资产。

**Lovable 的抽象：产物是生意，不是代码。** 平台界面始终是左边 chat（人类表达意图）、右边 preview（结果）。核心 thesis：**你不再需要像以前那样在意代码**。Hedin 承认自己写代码出身、对代码有感情，但「**真正重要的不是代码，而是结果（outcomes）**」——对用户而言，结果是做成一门生意、变现、为他人创造价值。平台因此分三层：**Agent**（专精造软件，可访问浏览器自我验证，连接 GitHub 写代码）、**Cloud**（数据库、认证、存储、后端计算、安全扫描、备份、日志等托管原语，**全部可被 agent introspection**，无需用户拼装第三方服务）、**Business capabilities**（收款、发邮件、SEO、Google/Meta 投放、analytics 与转化分析——**agent 全程在环**）。过去他们曾把 agent 单次工作上限设为 **30 分钟**（认为不可靠），现在取消上限，**agent 可连续工作 10 小时以上**。

**支柱一：agent runtime——inbox、trajectory、无状态进程。** 与 agent 交互的有三个来源：**人类、其他 agent、按计划唤醒的系统任务**。Lovable 给每个 agent 一个独立 **inbox**，任何来源往里面投消息；agent 在准备好时把消息抄进自己的 **trajectory**（任务历史）。**trajectory 以 git 为灵感**：append-only log，每个 event 指向父 event；于是天然获得 fork 能力——两个 event 指向同一父节点即成分支，**可在历史任意时点拉起并行 agent，而不必复制共享历史**。区别在于：**合并 agent trajectory 的语义不清晰，所以只 fork、不 merge**，并行 agent 之间通过消息通信。**prompt 与历史分离**：trajectory 记录全部事件（含每次 tool call 的成败），而 **prompt 不是存下来的，而是每次请求时从 log 渲染出来的**；好处是 compaction（对早期历史做摘要）可以按模型上下文长度、任务类型分别决定策略——**换模型不必重写历史**。现场 debug 工具用 **156 个 event 的滑块**演示了 UI 可渲染任意历史时点。**进程与历史分离**：跑 agent 的进程几乎无状态，每轮结束就把状态落进 task history，进程可以随时来去。原因很硬核：**Lovable 每天部署 700 次（约每 2 分钟一次）**——一个跑 10 小时的 agent 不能被部署打断，但又必须跑在最新代码上，**可能只是新功能，也可能是 Linux 内核的安全漏洞**。历史与进程解耦后，**同一个 task 可以由不同进程接力计算，跨部署持续工作**。

**支柱二：可 checkpoint、可 fork 的计算机。** agent 干活的地方是一台被**整体 checkpoint** 的机器。新项目从一个 **golden checkpoint** 启动：含 OS、系统服务、常用工具、已就绪的 dev server，覆盖磁盘、内存与运行中的进程，**整份拷贝约 230 毫秒**。项目自己的代码与依赖在运行中继续被 checkpoint：每轮结束存一次，需要时亚秒级拉起；**空闲约 10 分钟就 scale down**，回来时无感恢复，连在途请求都不会丢。更关键的是**计算机也能 fork**（支撑 draft 功能）：同时开多个环境试不同方案，**甚至上百个**。为此做了三层优化：① **RAM copy-on-write**——fork 本身几乎不占额外内存，**只有真正写入某页时才复制该页**；② **内存流式加载**——sandbox 需数百 MB 内存，从冷对象存储读出要几秒，改为流式后 **OS 所需内存先到就先启动**，进程随内存到位陆续工作；③ **fork Vite 并用 Rust 重写**——去掉 Node.js 依赖、只留 Rust 二进制，**代码启动快 2 倍，preview 从 14 秒降到 3 秒，内存占用降到 1/6.5**。掌握运行时也意味着掌握内存写入方式，反过来进一步放大 CoW 的收益。结果是**能并行跑大量 agent，让它们各自探索同一个 bug 的不同解法或性能优化方案——并行探索的前提是机器足够便宜**。

**支柱三：verification——内环与外环。** agent 要长时间自治，必须持续知道「上一步是好是坏」。**内环（turn 内）**：build 是否通过、有无 lint/type error、preview 有无 runtime error，以及计算机内的 **headless browser**，让 agent 自己点开网页探索、验证。**外环（turn 之间，agent 交还给用户时）**：来自生产的真实信号——**访客行为、用户在网上的反馈、对文案做自动 A/B test 看转化是否提升、以及支付流水等业务指标**。因为平台掌握这些业务原语，**agent 优化的不只是代码，还包括产品背后的商业策略**。

## 二、增量一：部署节奏与 agent 寿命的相容性

```python
"""部署频率与 agent 寿命的相容性：为什么进程与历史必须分离。

数字取自我的精读笔记：Lovable 每天部署 700 次（约每 2 分钟一次）；一个跑 10 小时的 agent 不能被部署打断，
但又必须跑在最新代码上；进程几乎无状态，每轮结束就把状态落进 task history；golden checkpoint 整份拷贝
约 230 毫秒；空闲约 10 分钟就 scale down，回来时无感恢复。
只依赖标准库；输出确定性。全部用 f-string。
"""
DEPLOY_PER_DAY = 700      # 每天部署次数（讲者给）
TASK_HOURS = 10.0         # agent 可连续工作时长（讲者给）
CKPT_MS = 230.0           # golden checkpoint 拷贝耗时（毫秒，讲者给）
TURN_MIN = 1.0            # 每轮时长（估）
IDLE_MIN = 10.0           # 空闲缩容阈值（讲者给）

deploy_interval_min = 1440.0 / DEPLOY_PER_DAY
print("一、部署节奏与任务寿命")
print(f"   部署间隔 = 1440/{DEPLOY_PER_DAY} = **{deploy_interval_min:.2f} 分钟**（讲者：约每 2 分钟一次）")
interrupts = TASK_HOURS * 60 / deploy_interval_min
print(f"   一个 {TASK_HOURS:.0f} 小时的任务里会碰上 **{interrupts:.0f} 次部署**")
print(f"   => 判据：**进程内保存状态的任务，平均每 {deploy_interval_min:.0f} 分钟就被打断一次**；")
print(f"      10 小时的任务需要 **{interrupts:.0f} 次接力**才能跑完——这就是「进程与历史分离」必须存在的原因。")
print()
print("二、checkpoint 的成本可以忽略，所以可以频繁存")
turns = TASK_HOURS * 60 / TURN_MIN
ckpt_total_s = turns * CKPT_MS / 1000
print(f"   每轮存一次 checkpoint -> {turns:.0f} 次 x {CKPT_MS:.0f} ms = **{ckpt_total_s:.0f} 秒**")
print(f"   占 {TASK_HOURS * 3600:.0f} 秒任务时长的 **{ckpt_total_s / (TASK_HOURS * 3600):.2%}**")
print(f"   => 判据：**checkpoint 的时间成本只有 {ckpt_total_s / (TASK_HOURS * 3600):.2%}，")
print("      所以「每轮存一次」是免费的保险——真正的约束是存储与写盘带宽，不是时间。")
print()
print("三、缩容阈值实际上只对长任务生效")
IDLE_SHARE = 0.30         # 任务里的空闲时间占比（估）
print(f"{'任务时长':<12}{'平均空闲时长(估)':<18}{'会触发缩容吗':<18}{'省下的窗口占比':>14}")
for task_min in (15, 30, 60, 120):
    avg_idle = task_min * IDLE_SHARE
    fires = avg_idle >= IDLE_MIN
    print(f"{str(task_min) + ' 分钟':<12}{avg_idle:>15.1f} 分钟{('是' if fires else '**否**'):>17}"
          f"{(IDLE_MIN / task_min if fires else 0):>13.0%}")
print()
print(f"   => 判据：**缩容阈值 {IDLE_MIN:.0f} 分钟相当于「只对长任务生效」的成本优化**——")
print("      短任务的空闲时长根本够不到阈值，机器会一直占着；")
print("      阈值调大 -> 内存贵、恢复快；调小 -> 内存省、恢复慢。")
print("      讲者选的 10 分钟意味着「一次空转超过 10 分钟就不值得为它留着机器」。")
```

输出：

```text
一、部署节奏与任务寿命
   部署间隔 = 1440/700 = **2.06 分钟**（讲者：约每 2 分钟一次）
   一个 10 小时的任务里会碰上 **292 次部署**
   => 判据：**进程内保存状态的任务，平均每 2 分钟就被打断一次**；
      10 小时的任务需要 **292 次接力**才能跑完——这就是「进程与历史分离」必须存在的原因。

二、checkpoint 的成本可以忽略，所以可以频繁存
   每轮存一次 checkpoint -> 600 次 x 230 ms = **138 秒**
   占 36000 秒任务时长的 **0.38%**
   => 判据：**checkpoint 的时间成本只有 0.38%，
      所以「每轮存一次」是免费的保险——真正的约束是存储与写盘带宽，不是时间。

三、缩容阈值实际上只对长任务生效
任务时长        平均空闲时长(估)         会触发缩容吗                   省下的窗口占比
15 分钟                   4.5 分钟            **否**           0%
30 分钟                   9.0 分钟            **否**           0%
60 分钟                  18.0 分钟                是          17%
120 分钟                 36.0 分钟                是           8%

   => 判据：**缩容阈值 10 分钟相当于「只对长任务生效」的成本优化**——
      短任务的空闲时长根本够不到阈值，机器会一直占着；
      阈值调大 -> 内存贵、恢复快；调小 -> 内存省、恢复慢。
      讲者选的 10 分钟意味着「一次空转超过 10 分钟就不值得为它留着机器」。
```

三处结论：

**第一，一个 10 小时的任务会碰上 292 次部署。** 部署间隔 = 1440/700 = **2.06 分钟**（讲者：约每 2 分钟一次）。**判据：进程内保存状态的任务，平均每 2 分钟就被打断一次**；10 小时的任务需要 **292 次接力**才能跑完——**这就是「进程与历史分离」必须存在的原因**，而不是因为「架构更优雅」。

**第二，checkpoint 的时间成本只有 0.38%，所以「每轮存一次」是免费的保险。** 每轮 1 分钟（估）→ 600 次 × 230 毫秒 = **138 秒**，占 36,000 秒任务时长的 **0.38%**。**判据：真正的约束是存储与写盘带宽，不是时间**——而这两项都不在脚本的模型里，是我没有建模的部分。

**第三，缩容阈值 10 分钟相当于「只对长任务生效」的成本优化。** 若任务的空闲占比 30%（估）：15 分钟任务的平均空闲 4.5 分钟（**够不到阈值，不缩容**）、30 分钟 9 分钟（**也不缩容**）、60 分钟 18 分钟（缩容）、120 分钟 36 分钟（缩容）。**判据：短任务的机器会一直占着**，阈值调大 → 内存贵、恢复快；调小 → 内存省、恢复慢。讲者选的 10 分钟意味着「一次空转超过 10 分钟就不值得为它留着机器」。

## 三、增量二：CoW + Rust 重写——让「上百个并行环境」变可行

```python
"""CoW 与 Rust 重写：让「上百个并行环境」变可行的两项账。

数字取自我的精读笔记：RAM copy-on-write——fork 本身几乎不占额外内存，只有真正写入某页时才复制该页；
sandbox 需数百 MB 内存，从冷对象存储读出要几秒，改为流式加载后 OS 所需内存先到就先启动；
fork Vite 并用 Rust 重写，去掉 Node.js 依赖、只留 Rust 二进制，代码启动快 2 倍，preview 从 14 秒降到 3 秒，
内存占用降到 1/6.5；计算机也能 fork，同时开多个环境试不同方案，甚至上百个。
只依赖标准库；输出确定性。全部用 f-string。
"""
SANDBOX_MB = 512.0        # 单个 sandbox 需要的内存（MB，估，「数百 MB」）
FORKS = 100               # 并行环境数（讲者给「甚至上百个」）
WRITE_FRAC = 0.05         # 每个分支实际写入的内存比例（估）
RUST_MEM_RATIO = 1 / 6.5  # Rust 重写后的内存占用比例（讲者给）
PREVIEW_BEFORE = 14.0     # preview 启动时间（秒，讲者给）
PREVIEW_AFTER = 3.0       # 重写后（讲者给）
CODE_SPEEDUP = 2.0        # 代码启动快 2 倍（讲者给）

print("一、fork 的内存账（CoW vs 全量复制）")
full = FORKS * SANDBOX_MB
cow = FORKS * SANDBOX_MB * WRITE_FRAC
print(f"   {SANDBOX_MB:.0f} MB x {FORKS} 个 fork：")
print(f"      全量复制 **{full / 1024:.1f} GB**；CoW（只复制被写入的 {WRITE_FRAC:.0%}）**{cow / 1024:.2f} GB**")
print(f"      => 差 **{full / cow:.0f} 倍**")
print(f"   判据：**fork 的成本取决于「写了多少」，不是「fork 了多少个」**——")
print(f"      分支越轻（写入越少），并行度就越高；这是「上百个环境」能存在的前提。")
print()
print("二、Rust 重写的收益叠在 CoW 之上")
rust_mb = SANDBOX_MB * RUST_MEM_RATIO
print(f"   内存 {SANDBOX_MB:.0f} MB -> {rust_mb:.0f} MB（1/{1 / RUST_MEM_RATIO:.1f}）；"
      f"{FORKS} 个 fork 全量复制 **{rust_mb * FORKS / 1024:.1f} GB**（原 {full / 1024:.1f} GB）")
rust_cow = rust_mb * FORKS * WRITE_FRAC
print(f"      再叠 CoW（只复制被写入的 {WRITE_FRAC:.0%}）-> **{rust_cow / 1024:.2f} GB**")
print(f"   => 叠加后比「Node + 全量复制」省 **{full / rust_cow:.0f} 倍**"
      f"（Rust 内存 {full / (rust_mb * FORKS):.1f}x + CoW {1 / WRITE_FRAC:.0f}x）")
print()
print("三、启动时间的收益要乘在「每个 turn 都要预览」上")
for turns_per_task in (20, 100):
    before = turns_per_task * PREVIEW_BEFORE / 60
    after = turns_per_task * PREVIEW_AFTER / 60
    print(f"   一个任务 {turns_per_task:>3} 轮、每轮一次 preview："
          f"{before:.1f} 分钟 -> {after:.1f} 分钟（省 {before - after:.1f} 分钟）")
print()
print("   => 判据：**启动时间不是体验问题，是乘数**——")
print(f"      14 秒 -> 3 秒是 {PREVIEW_BEFORE / PREVIEW_AFTER:.1f} 倍，但只有乘上每任务的轮数才是真实收益；")
print(f"      再叠上「代码启动快 {CODE_SPEEDUP:.0f} 倍」，单次启动总共快 {PREVIEW_BEFORE / (PREVIEW_AFTER / CODE_SPEEDUP):.1f} 倍量级。")
print()
print("四、内存流式加载：省的是启动时间，不是内存")
print("   讲者：sandbox 需数百 MB 内存，从冷对象存储读出要几秒；改为流式后，OS 所需内存先到就先启动，")
print("   进程随内存到位陆续工作——省掉一段启动时间。")
print("   => 判据：**流式加载把「等全部内存就绪」换成「等 OS 就绪」**，")
print("      所以它优化的是启动延迟；内存本身仍然要占（只是晚一点到）。")
```

输出：

```text
一、fork 的内存账（CoW vs 全量复制）
   512 MB x 100 个 fork：
      全量复制 **50.0 GB**；CoW（只复制被写入的 5%）**2.50 GB**
      => 差 **20 倍**
   判据：**fork 的成本取决于「写了多少」，不是「fork 了多少个」**——
      分支越轻（写入越少），并行度就越高；这是「上百个环境」能存在的前提。

二、Rust 重写的收益叠在 CoW 之上
   内存 512 MB -> 79 MB（1/6.5）；100 个 fork 全量复制 **7.7 GB**（原 50.0 GB）
      再叠 CoW（只复制被写入的 5%）-> **0.38 GB**
   => 叠加后比「Node + 全量复制」省 **130 倍**（Rust 内存 6.5x + CoW 20x）

三、启动时间的收益要乘在「每个 turn 都要预览」上
   一个任务  20 轮、每轮一次 preview：4.7 分钟 -> 1.0 分钟（省 3.7 分钟）
   一个任务 100 轮、每轮一次 preview：23.3 分钟 -> 5.0 分钟（省 18.3 分钟）

   => 判据：**启动时间不是体验问题，是乘数**——
      14 秒 -> 3 秒是 4.7 倍，但只有乘上每任务的轮数才是真实收益；
      再叠上「代码启动快 2 倍」，单次启动总共快 9.3 倍量级。

四、内存流式加载：省的是启动时间，不是内存
   讲者：sandbox 需数百 MB 内存，从冷对象存储读出要几秒；改为流式后，OS 所需内存先到就先启动，
   进程随内存到位陆续工作——省掉一段启动时间。
   => 判据：**流式加载把「等全部内存就绪」换成「等 OS 就绪」**，
      所以它优化的是启动延迟；内存本身仍然要占（只是晚一点到）。
```

三处结论：

**第一，fork 的成本取决于「写了多少」，不是「fork 了多少个」。** 512 MB × 100 个 fork：全量复制 **50.0 GB**，CoW（只复制被写入的 5%，估）**2.50 GB**，**差 20 倍**。**判据：分支越轻（写入越少），并行度就越高**——这是「上百个环境」能存在的前提。

**第二，Rust 重写的收益叠在 CoW 之上。** 内存 512 MB → 79 MB（1/6.5）；100 个 fork 全量复制 **7.7 GB**；再叠 CoW → **0.38 GB**。**叠加后比「Node + 全量复制」省 130 倍**（Rust 内存 6.5× + CoW 20×）。**判据：掌握运行时也意味着掌握内存写入方式——反过来进一步放大 CoW 的收益**（讲者原话）。

**第三，启动时间不是体验问题，是乘数。** preview 14 秒 → 3 秒是 4.7 倍，但只有乘上每任务的轮数才是真实收益：一个 20 轮的任务省 **3.7 分钟**，100 轮的任务省 **18.3 分钟**；再叠上「代码启动快 2 倍」，单次启动总共快 **9.3 倍**量级。**判据：这类优化的账必须乘在调用次数上**——孤立地报「快 4.7 倍」是误导。

**第四，内存流式加载省的是启动时间，不是内存。** **判据：流式加载把「等全部内存就绪」换成「等 OS 就绪」**——内存本身仍然要占（只是晚一点到）；官方补充它还顺带省掉了「冷对象存储 → 磁盘 → VM 内存」的整段延迟。

## 四、增量三：存 log 不存 prompt——渲染很便宜，但 compaction 很有损

```python
"""存 log 不存 prompt：渲染成本 vs 模型延迟，以及 compaction 的有损代价。

数字取自我的精读笔记：trajectory 记录全部事件（含每次 tool call 的成败），prompt 不是存下来的，
而是每次请求时从 log 渲染出来的；好处是 compaction（对早期历史做摘要）可以按模型上下文长度、
任务类型分别决定策略——换模型不必重写历史；现场 debug 工具用 156 个 event 的滑块演示了 UI 可渲染任意历史时点。
只依赖标准库；输出确定性。全部用 f-string。
"""
EVENTS = 156             # 讲者 demo 用的 event 数
TOK_PER_EVENT = 200      # 每个 event 的平均 token（估）
WINDOW = 128_000         # 上下文窗口（token，估）
SUMMARY_TOK = 2_000      # compaction 摘要长度（token，估）
RENDER_MB_S = 10.0       # 渲染吞吐（MB/秒，估）
FIRST_TOKEN_S = 0.5      # 模型首 token 延迟（秒，估）

print("一、渲染成本相对于模型延迟可以忽略")
total_tokens = EVENTS * TOK_PER_EVENT
total_bytes = total_tokens * 4          # 约 4 字节/token
render_s = total_bytes / (RENDER_MB_S * 1024 * 1024)
print(f"   {EVENTS} 个 event x {TOK_PER_EVENT} token = **{total_tokens:,} token**（约 {total_bytes / 1024:.0f} KB）")
print(f"   渲染耗时（{RENDER_MB_S:.0f} MB/秒 估）= **{render_s * 1000:.1f} 毫秒**")
print(f"   相对首 token 延迟 {FIRST_TOKEN_S * 1000:.0f} 毫秒（估）-> 占比 **{render_s / FIRST_TOKEN_S:.1%}**")
print()
print(f"   => 判据：**「每次请求都渲染」在成本上站得住**——渲染比首 token 快 "
      f"{FIRST_TOKEN_S / render_s:.0f} 倍；")
print("      真正贵的从来不是「重算」，是「重写存储格式」。")
print()
print("二、compaction 是有损的，而「换模型不必重写历史」的收益建立在「压缩后仍够用」上")
kept = SUMMARY_TOK / total_tokens
print(f"   {total_tokens:,} token -> 摘要 {SUMMARY_TOK:,} token = 保留 **{kept:.1%}**（压缩 {1 - kept:.1%}）")
print(f"   占上下文窗口：未压缩 {total_tokens / WINDOW:.1%} -> 压缩后 {SUMMARY_TOK / WINDOW:.1%}")
print()
print("   => 判据：**compaction 把 93.6% 的历史压掉了**；")
print("      所以「换模型时重渲染原始 log」和「换模型时复用压缩摘要」是两件事——")
print("      **前者保留信息，后者保留便宜**；只有当摘要足够用时后者才对。")
print("      讲者的原话是「compaction 可以按模型上下文长度、任务类型分别决定策略」，")
print("      也就是说**压缩策略应该跟着模型走，而不是固化在 log 里**。")
print()
print("三、只 fork 不 merge：语义问题不是工程问题")
print("   讲者：trajectory 以 git 为灵感（append-only log，每个 event 指向父 event），天然获得 fork 能力，")
print("   而**不必复制共享历史**；但**合并 agent trajectory 的语义不清晰，所以只 fork、不 merge**，")
print("   并行 agent 之间通过消息通信。")
print("   => 判据：**fork 是加法（append-only），merge 需要定义偏序与冲突解决**——")
print("      两个 agent 各自改了同一处，谁的算对，没有唯一答案；")
print("      所以**用消息通信替代 merge，把裁决留给「懂意图」的那一方**（人或主 agent），")
print("      而不是让日志结构去承担它承担不了的语义。")
```

输出：

```text
一、渲染成本相对于模型延迟可以忽略
   156 个 event x 200 token = **31,200 token**（约 122 KB）
   渲染耗时（10 MB/秒 估）= **11.9 毫秒**
   相对首 token 延迟 500 毫秒（估）-> 占比 **2.4%**

   => 判据：**「每次请求都渲染」在成本上站得住**——渲染比首 token 快 42 倍；
      真正贵的从来不是「重算」，是「重写存储格式」。

二、compaction 是有损的，而「换模型不必重写历史」的收益建立在「压缩后仍够用」上
   31,200 token -> 摘要 2,000 token = 保留 **6.4%**（压缩 93.6%）
   占上下文窗口：未压缩 24.4% -> 压缩后 1.6%

   => 判据：**compaction 把 93.6% 的历史压掉了**；
      所以「换模型时重渲染原始 log」和「换模型时复用压缩摘要」是两件事——
      **前者保留信息，后者保留便宜**；只有当摘要足够用时后者才对。
      讲者的原话是「compaction 可以按模型上下文长度、任务类型分别决定策略」，
      也就是说**压缩策略应该跟着模型走，而不是固化在 log 里**。

三、只 fork 不 merge：语义问题不是工程问题
   讲者：trajectory 以 git 为灵感（append-only log，每个 event 指向父 event），天然获得 fork 能力，
   而**不必复制共享历史**；但**合并 agent trajectory 的语义不清晰，所以只 fork、不 merge**，
   并行 agent 之间通过消息通信。
   => 判据：**fork 是加法（append-only），merge 需要定义偏序与冲突解决**——
      两个 agent 各自改了同一处，谁的算对，没有唯一答案；
      所以**用消息通信替代 merge，把裁决留给「懂意图」的那一方**（人或主 agent），
      而不是让日志结构去承担它承担不了的语义。
```

三处结论：

**第一，「每次请求都渲染」在成本上站得住。** 156 个 event × 200 token（估）= **31,200 token**（约 122 KB），渲染耗时（10 MB/秒，估）= **11.9 毫秒**，相对首 token 延迟 500 毫秒（估）只占 **2.4%**。**判据：渲染比首 token 快 42 倍**——**真正贵的从来不是「重算」，是「重写存储格式」**。

**第二，compaction 是有损的，而「换模型不必重写历史」的收益建立在「压缩后仍够用」上。** 31,200 token → 摘要 2,000 token = 保留 **6.4%**（**压掉 93.6%**）；占上下文窗口从 24.4% 降到 1.6%。**判据：「换模型时重渲染原始 log」和「换模型时复用压缩摘要」是两件事**——**前者保留信息，后者保留便宜**；只有摘要足够用时后者才对。而讲者自己说的是「compaction 可以按模型上下文长度、任务类型**分别决定策略**」，也就是**压缩策略应该跟着模型走，而不是固化在 log 里**。

**第三，只 fork 不 merge 是语义问题，不是工程问题。** **判据：fork 是加法（append-only），merge 需要定义偏序与冲突解决**——两个 agent 各自改了同一处，谁的算对，没有唯一答案；所以**用消息通信替代 merge，把裁决留给「懂意图」的那一方**（人或主 agent），而不是让日志结构去承担它承担不了的语义。官方补充的一句也重要：agent 可以「**多台 agent 共用同一台 computer**」——这让「不 merge」的代价进一步降低，因为并行不一定要靠机器隔离。

## 五、把三个模型套回本章（判据清单）

1. **部署间隔 2.06 分钟**；10 小时的任务碰上 **292 次部署** -> **进程与历史分离是必需，不是优雅**。
2. **checkpoint 时间成本 0.38%**（600 次 × 230 ms = 138 秒）-> **每轮存一次是免费保险**，约束在存储与带宽。
3. **缩容阈值 10 分钟只对长任务生效**（15/30 分钟任务的空闲根本够不到阈值）。
4. **CoW 让 100 个 fork 的内存从 50.0 GB 降到 2.50 GB（20 倍）**。
5. **Rust 重写 + CoW 叠加：省 130 倍**（6.5× 内存 × 20× CoW）。
6. **启动时间是乘数**：preview 4.7 倍 × 每任务轮数 -> 100 轮任务**省 18.3 分钟**；叠「代码启动快 2 倍」单次共 **9.3 倍**。
7. **流式加载省启动时间不省内存**（等 OS 就绪，而不是等全部内存）。
8. **渲染 12 毫秒 vs 首 token 500 毫秒 = 2.4%** -> 「每次请求都渲染」站得住。
9. **compaction 保留 6.4%、压掉 93.6%** -> **「重渲染原始 log」保留信息，「复用摘要」保留便宜**。
10. **fork 是加法、merge 需要偏序与冲突解决** -> 用消息通信替代 merge，把裁决留给懂意图的一方。

## 六、这一章不重复已发的内容

- **分支、隔离与尾部时间**：见《[可分支的三笔账](/blog/branchable-infra-cow-parallel-tail-latency-computed/)》——那篇讲**数据库层**的分支原语（Neon 的 copy-on-write、分支隔离、并行探索的临界条件）；本文讲**agent 运行时层**的分支（trajectory fork、整机 checkpoint、RAM CoW），两者是同一套思路在不同层的实现。
- **告警扇出、公平排队与自证比例**：见《[平台侧的三笔账](/blog/agent-platform-alert-fanout-fair-queue-proof-coverage-computed/)》——那篇讲**生产平台的物理约束**（容量、排队、去重、合并队列）；本文讲**单次 agent 任务需要什么样的机器与历史**，是同一侧问题的另一面。
- **循环节奏、失败分桶与可验证性**：见《[递归改进的三笔账](/blog/recursive-self-improvement-cadence-buckets-verifiable-loop-computed/)》——那篇的循环跑在离线 eval 上；本文的**内环/外环验证**是它在生产侧的对应物，而且外环的信号是**业务指标**（转化率、支付流水）而不只是技术指标。

## 七、这三个模型判不了什么

- **每轮时长（估 1 分钟）、任务空闲占比（估 30%）、单 sandbox 内存（估 512 MB）、分支写入比例（估 5%）、event 平均 token（估 200）、上下文窗口（估 128K）、摘要长度（估 2,000）、渲染吞吐（估 10 MB/s）、首 token 延迟（估 500 ms）全是我设的**，讲者一个都没给。**CoW 的 20 倍完全取决于「分支写了 5%」这个假设**：写入比例翻到 20%，优势降到 5 倍。
- **讲者给的 700 次/天是 Lovable 自己的部署频率**，不是 agent 平台的一般值；「约每 2 分钟一次」与我算的 2.06 分钟一致。
- **156 个 event 是讲者 demo 滑块的示例**，不是典型任务长度；真实任务的 event 数可能差两个数量级（长任务），而渲染成本与 compaction 保留率都随长度线性变化。
- **compaction 的 93.6% 压缩率是我用「摘要 2,000 token」估的**；真实摘要长度取决于任务类型（讲者自己说 compaction 策略要按任务类型定），所以「保留 6.4%」不是一个普适值。
- **第一篇没有建模「部署 700 次」的成本**——每天 700 次部署意味着代码发布频率极高，而**部署本身也可能是 bug 的来源**；这层风险讲者提了一句（Linux 内核安全漏洞）但没展开。
- **第二篇没有算 CPU 与磁盘**：CoW 只省内存，Rust 重写省的是内存与启动时间，而 100 个并行环境的 CPU 总量、磁盘 IO 与网络带宽都没有上限约束——**并行度的真正天花板可能不在内存**。
- **第三篇的「渲染成本可忽略」只在「渲染比首 token 快」时成立**；若历史长到渲染本身要几百毫秒（例如 100 万 token 的 log），结论会翻转——而 compaction 正是为了防止这件事。
- **「架构复杂度必须匹配当下的模型能力」这个判断我用两个数字支撑（700 次/天、10 小时 agent），但它本身是讲者的经验判断**，我的模型只能说明「在这种部署节奏下进程内状态不可行」，不能证明「多 agent 架构在 2023 年必然失败」。

## FAQ（八、常见问题）

**为什么必须是「进程与历史分离」？** 因为 **Lovable 每天部署 700 次（约每 2 分钟一次）**。一个跑 10 小时的任务会碰上 **292 次部署**——它不能被部署打断，但**必须跑在最新代码上**（可能只是新功能，也可能是 **Linux 内核的安全漏洞**）。所以进程几乎无状态，每轮把状态落进 task history，**同一个 task 由不同进程接力计算**。判据：这不是架构洁癖，是部署节奏逼出来的。

**checkpoint 要花多久？** golden checkpoint 整份拷贝约 **230 毫秒**（含 OS、系统服务、常用工具、已就绪的 dev server，覆盖磁盘、内存与运行中的进程）；每轮存一次的话，10 小时任务累计 **138 秒**，只占 **0.38%**。**判据：checkpoint 的时间成本可以忽略，真正的约束是存储与写盘带宽**。

**「上百个并行环境」怎么养得起？** 靠三层优化叠加：**RAM copy-on-write**（fork 几乎不占额外内存，只有真正写入某页才复制该页）→ 100 个 fork 的内存从 50.0 GB 降到 2.50 GB（**20 倍**）；**内存流式加载**（OS 所需内存先到就先启动，省掉一整段启动延迟）；**fork Vite 用 Rust 重写**（去掉 Node.js，内存降到 1/6.5、preview 14 秒→3 秒、代码启动快 2 倍）→ **叠加后省 130 倍**。**判据：并行探索的前提是机器足够便宜**。

**preview 从 14 秒到 3 秒，值多少？** **别孤立地看 4.7 倍**——它要乘在每任务的轮数上：20 轮的任务省 **3.7 分钟**，100 轮的任务省 **18.3 分钟**；再叠上「代码启动快 2 倍」，单次启动共快 **9.3 倍**量级。**判据：这类优化的账必须乘在调用次数上。**

**为什么存 log 而不是存 prompt？** 因为 **prompt 是每次请求时从 log 渲染出来的**：trajectory 记录全部事件（含每次 tool call 的成败），而 prompt 不是存储物。于是 compaction 可以按**模型上下文长度与任务类型分别决定策略**，**换模型不必重写历史**。成本上站得住：156 个 event ≈ 31,200 token，渲染只要 **11.9 毫秒**，相对首 token 延迟只占 **2.4%**。

**那 compaction 的代价呢？** **它是有损的**：31,200 token 压到 2,000 token = **保留 6.4%、压掉 93.6%**。**判据：「换模型时重渲染原始 log」保留信息，「复用压缩摘要」保留便宜**——只有摘要够用时后者才对。讲者自己的话是「compaction 可以按模型上下文长度、任务类型分别决定策略」，也就是**压缩策略该跟着模型走，而不是固化在 log 里**。

**为什么只 fork 不 merge？** 因为**分叉语义清楚、合并语义不清**：两个 agent 各自改了同一处，谁的算对没有唯一答案。所以并行 agent 之间**用消息通信**，把裁决留给懂意图的一方（人或主 agent）。官方还补充了一条让代价更低的机制：**多台 agent 可以共用同一台 computer**——并行不一定要靠机器隔离。

**「两次架构回摆」给了什么教训？** 2023 年他们预判「智能会持续进化」，建了一套多 agent 框架（主 agent + implementation/front-end/backend agent 互相发消息），有论文背书、看起来很美，实际**完全不 work，只让产品变差**；2024 年底退回「几个小模型做知识检索 + 一个主模型在同一条消息里既回复用户又写代码」，如今 agent 重新上线，跑到**每分钟十亿级 token**。**判据：架构复杂度必须匹配当下的模型能力**——同一套设计，2023 年是负债，2026 年才是资产。

## 出处

- 源（我的精读笔记，已按官方稿校订）：`02-课程体系/AIE-Code-Summit-2026/04-综合与展望/Fabian Hedin - What it takes to set intelligence free.md`。
- 演讲：AIE Code Summit 2026 Day 1 · Mainstage《What it takes to set intelligence free》，讲者 Fabian Hedin（Lovable），官方录屏 07:06:10–07:28:08、直播回放 7:26:06–7:47:23（两套时间戳相差约 20 分钟，不可混用）；官方议程见 [ai.engineer/code/2026](https://ai.engineer/code/2026/schedule)。官方 Day 1 中英对照演讲稿随大会发放；本文按导读式处理，不引用官方译稿原文、不搬附件图。
- 官方稿的修正（**「每分钟十亿级 token」而非每秒**、"spawn them outright"、Vite 的转写校正、**收尾并未被截断**、官方摘要与官方稿「概要」是两段不同文本需注明出处）与官方补充（多台 agent 共用同一台 computer、分叉语义清楚合并语义不清、自动 A/B 测试、Linux 内核安全漏洞这条部署动机、流式加载省掉「冷对象存储→磁盘→VM 内存」整段延迟）已在正文说明。
- **数字全部核对一致、无需改动**：700 次/天（约每两分钟一次）、156 个 event 的滑块、golden checkpoint 拷贝约 230 毫秒、Vite 改写后 preview 14 秒→3 秒、内存占用减少 6.5 倍、单 sandbox 数百 MB 内存、agent 单次上限 30 分钟→10 小时以上。
- 本文三个脚本为自写增量，仅依赖 Python 标准库，在 Python 3.14.9 上实跑通过，输出与正文结果块逐行一致（三段计算均不含随机数，两次运行输出一致）。
