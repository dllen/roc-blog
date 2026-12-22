---
title: "让不同 Coding Agent 共享记忆，先统一事实再统一提示词"
date: 2026-12-21
description: "AGENTS.md 解决了规则统一，没解决知识统一；内置记忆又不跨机器。本文结合共享知识层与第二大脑实践，说明事实该放在哪、谁来写、写入路径怎么控，以及两个判据型实验如何告诉你这套东西真的成立。"
tldr: "共享记忆分两层：规则进 AGENTS.md，知识进可 grep 的文件；知识要由强模型写、事前组织、限定权限，否则 Agent 会自信地引用错东西。"
keywords: ["Agent记忆", "Coding Agent", "第二大脑", "Obsidian", "知识库"]
taxonomies:
  tags: ["AI Agent", "知识管理", "代码工程", "工程实践"]
extra:
  update_date: 2026-12-21
aliases: ["/blog/shared-memory-for-coding-agents/"]
draft: false
---

这篇整理自 Arindam Majumder、Mr. Buzzoni、Bober Smart 关于 Coding Agent 共享记忆和第二大脑的四份实践。它们共同面对一个场景：人可以在多个 Agent 之间切换，却不想重复解释项目约束。

## 规则统一了，答案还是不一样

Arindam 的经历是：先用 AGENTS.md 解决了半个问题——Codex、Cursor、OpenCode 都读它，Claude Code 现在也原生读了。一份规则文件，所有 Agent 通用。他也这么做了。

然后他让 Claude Code、Codex、Cursor、OpenCode 在同一个代码库的不同仓库里工作。每个 Agent 都完美地读了自己的 AGENTS.md，给出的答案却不一样。

原因是 AGENTS.md 装的是规则，不是知识。运行手册、API 文档、那个决定及其理由，都住在别的地方。

而这还只是一台机器。内置记忆是跟着工具走的：Claude Code 的文档说得很直白，auto memory 是机器本地的，不跨机器共享。你同事的 Agent 从你的 Agent 那里学不到任何东西，你的 Codex 也从你的 Claude Code 那里学不到。

## 一个能验的判据

Arindam 用的测试是：两个仓库、两个 Agent、一个问题——「我们支付 API 的重试策略是什么？」

改造之前：Claude Code 在 api/ 仓库里找到一份恰好在那个仓库里的文档；Codex 在 web/ 仓库里什么都没找到，于是写了一个自信的、错误的答案。

改造之后：两个都在同一个服务器上跑同一个搜索（`grep -r 'retry' /`），同一个文件、同一个答案，两个仓库都一样。他改一次文档，两个 Agent 下次读的时候都看到改动。

他给这句话的判断是：过不了这个测试，你的 Agent 就没有共享记忆，它们只是共享了一个命名约定。

## 规则文件里只放规则

Arindam 是慢慢学到的：AGENTS.md 曾经长到装下部署运行手册、两个 API 怪癖和一条迁移说明。每个会话、每个 Agent 都要为全部内容付费，包括那些只改了变量名的会话。

Claude Code 的文档建议每个指令文件控制在 200 行以内，因为文件更长会花掉更多上下文、也降低遵循度。而 `@path` 导入并不能省事——导入的文件在启动时同样加载。

所以他的 AGENTS.md 只放规则，加一节说明知识在哪，形状大致是：

```markdown
# AGENTS.md

## Build and test
- Install: `pnpm install`
- Test: `pnpm test` (run before every commit)
- Lint: `pnpm lint`

## Conventions
- TypeScript strict mode. No `any` in new code.
- API handlers live in `src/api/handlers/`.
- Use the shared `retry()` helper. Never hand-roll retry loops.

## Never
- Never push to main.
- Never edit files under `migrations/` that are already merged.
- Never commit `.env` files.

## Team knowledge
Runbooks, API docs, decisions and incident notes are NOT in this repo.
They live in the shared knowledge repository (MCP server `openlore`).
Before answering questions about how a system behaves, why something was built
a certain way, or whether this happened before, search that repository first.
```

他的判据是一句话：如果它不是每个会话都成立的东西，就不该在 AGENTS.md 里。

验证方式也很直接：`wc -l AGENTS.md` 在 200 以内；在 Claude Code 里 `/memory` 能看到 AGENTS.md 的路径；在其他 Agent 里问「你的项目指令对测试说了什么」，看答案是否引用了那个文件。

还有一个容易踩的坑：Claude Code 只在工作目录或其上级没有 CLAUDE.md、`.claude/CLAUDE.md` 或 CLAUDE.local.md 时才读 AGENTS.md。如果项目需要 CLAUDE.md，就在它顶部放 `@AGENTS.md`。

## Agent 不浏览，它们搜索

Arindam 的第一个知识目录是 wiki 的镜像：长页面，标题叫「后端笔记」「杂项」。Agent grep「retry」，拿到四个巨型文件里的十二条命中，读了第一条就停了。

他的结论：文档不匹配搜索，就不存在。

由此得出的目录规则：

`decisions/` 回答「为什么是这样」——Agent 最需要这个，也最难找到。
`incidents/` 回答「以前发生过吗」——防止 Agent 重演一次线上故障的最强防线。
`glossary.md` 把内部词汇映射到普通词，这样 grep「ledger」也能命中「LDG」。
一个主题一个文件：`payments-retries.md`，不是 `payments.md`——文件名是 grep 首先显示的东西。
把关键词写进开头几行——标题和第一段要用人真会搜的词：「retry」「backoff」「timeout」。
用代码的叫法命名——如果函数叫 `retryWithBackoff`，文档里就写 `retryWithBackoff`。
文件保持短——需要滚动才能看完的文档就拆开并链接。

验证方式：拿你们团队问得最多的三个问题去 grep 自己的文档，如果正确的文件不在前几条命中里，就改名或者改它的开头几行。

## 共享层怎么落地，以及它的权限边界

Arindam 用的是 OpenLore：开源（Apache 2.0），单个 Go 二进制，通过 MCP 和 SSH 把一个 Markdown 目录提供给所有 Agent。没有向量数据库，没有摄入流水线，没有 SDK——Agent 用 cat、grep 和 find。

他在信任它之前检查了三件事：给 shell Agent 的是一个内存中的 Go 解释器，不是真的 OS shell——没有 shell 逃逸、没有进程执行、正常会话里没有环境网络访问；默认只读。

他强调了一个原则性的提醒：一个能读一切的 Agent 会引用一切，包括那份它本不该引用的文档。

没有认证时，MCP 客户端以 OpenLore 内置的 guest 身份连接，能看到每个文件。在笔记本上无所谓；但一旦客户相关的故障记录和公开 API 文档挨着，就不行了。

权限是三档——ro、publish、rw，按角色和按文档集分配。他的默认是：Agent 对任务需要的东西拿 ro，对一个收件箱拿 publish，rw 一律不给。

写入路径的设计也很克制：publish 授权只允许某个身份写进一个 inbox 目录，落到 `inbox/` 里；尝试覆写已有文档会返回只读文件系统错误；每次变更记录操作者和内容哈希。他审核之后再提升为正式文档。

最后是清理：OpenLore 记录阅读分析，它的文档里有一个配方——Agent 给最久没人读的文件排序，写一份带日期的清理报告。Agent 建议，他批准，不自动删任何东西。

## 第二大脑：先组织，再提问

Buzzoni 那份材料从另一端切入。他的问题是：每次 Claude 会话都一样——你粘贴上下文、再解释一遍项目、指出重要文件，二十分钟后它知道了昨天知道的一切，然后窗口一关，全没了。

行业的答案是记忆层——在你提问之前就决定该记什么的工具。他试了几个，「它们用极高的自信记住了错误的东西」。

改变他想法的是 2026 年 10 月的两篇论文。

第一篇是上海交大的 MemoryTax，问了一个尖锐的问题：一旦模型强到能自己搜索，设计出来的记忆还有用吗？作者跑了 419 轮、152 个问题的一次长对话，跑了四种记忆方法、三种编码 Agent，三种模型做读者。

结果是：换成 Opus 5.5，一个搜索原始历史的 Agent 在 BrowseComp-Plus 上打到 99%，成本不到全量上下文的一半；比最强的检索和预计算基线高 33 分。而 Mem0 只在 GPT-4o-mini 上赢过，构建它的成本比整轮全量上下文还高。

第二篇是 Stanford 的 Librarian Agents，从另一侧来：一个 builder Agent 先读原始文档，把它们变成带引用链接的文件层级，问题之后才来，回答 Agent 在这个预备好的工作区里工作。

三条结论从这两篇里掉出来，而且下面整套构建都是从它们推出来的：

记忆的上限由写它的人决定——更强的读者救不回更弱的写手漏掉的东西。所以页面要由你最强的模型写。
在任何人提问之前先组织——Stanford 那个 builder 提前把昂贵的思考做了一次，之后每个问题都更便宜也更好。这是按排班表工作的图书管理员。
放在模型能搜的普通文件里——两个赢家都是 Agent 在读文件，中间没有不透明的存储层。

Karpathy 在他的 llm-wiki idea 文件里用一句话描述了这个模式：「Obsidian 是 IDE，LLM 是程序员，wiki 是代码库。」

## 强模型写页，便宜模型干活

Buzzoni 的构建里，Opus 5.5 是图书管理员，三个更便宜的 Worker 围着它转，整体跑在 $20 的 Claude 订阅加上大约每月 $1.26 上。

分工的逻辑正是从上面那三条推出来的。他明确说：用 Opus 5.5 做所有事是可行的，那也是跑一个 vault 最贵的办法；大部分工作是读、分类、检查，小模型或决策模型做得好得多；而写作要留给 Opus，因为 MemoryTax 找到的那个上限。

Jev 在这里当一个约十分之一秒回答是/否分叉的脚本用——比如判断 `index` 里是不是已经有一页对应同一来源。Jev 不确定的往上走给 Opus。

夜间班次是关键：在 vault 里，「提前组织」意味着用 cron 和 Claude Code 的无头模式跑夜班——执行 LINT 规则、执行 curate 技能、写一份报告说明今天改了什么、发现了什么冲突、提议了什么修复但没有应用。早上八点你打开报告目录，配着咖啡，批准你同意的修复、驳回其余的。这是你每天的全部成本：大约五分钟阅读。

## 两个必须写下来的风险

Buzzoni 的构建里有两条风险值得单独记住，因为它们直接来自共享记忆的结构。

第一条是 web 剪藏里的提示注入。一篇 NUS 的论文（From Approval to Abuse，10 月 16 日）在仓库里植入指令，包括 Claude Code 在内的编码 Agent 有 58% 的运行因此请求了危险地宽泛的权限；而在用户批准的情况下，攻击在 81% 的情况下完成。

一个装满剪藏网页的 vault 正是那类输入。所以规则必须用硬限制兜住：`.claude/settings.json` 里 deny 掉 `Edit(raw/**)`、`Write(raw/**)`、`Bash(rm:*)`、`Bash(curl:*)`、`WebFetch`，只 allow 读和写 `wiki/**`、`reports/**`。而且当 Claude Code 在运行中提议新的「always allow」规则时，点之前读两遍。

第二条是技能互相覆盖。Buzzoni 引用一篇 USC 的论文（One Skill Takes Over，10 月 18 日）：把两个为同一份工作写的技能装进一个 Agent。单独用时，每个技能的规则有 93–99% 被遵循；旁边放一个对手技能，就掉到 61–62%，因为其中一个技能直接接管了。而把两份合并成一个文件（由 Opus 5.5 写），七个模型全部回到 96–99%。

所以规则是：一个活一个技能，总共三个。永远不要在你自己那个 ingest 技能旁边再装别人仓库里的第二个 ingest 技能——把它并进你自己的。

## 更简单的那一版

Bober Smart 那份材料把整件事压到了最小，值得对照着看，因为它的结论常常和「上工具」相反。

「第二大脑」听起来有点装，但说到底就是几个躺在几个文件夹里的文本文件，由一个索引文件引导 AI 去哪找。不用 Obsidian，不用复杂数据库，不用臃肿应用，就磁盘上的普通 Markdown。

黄金法则：一个主题一个文件。CLAUDE.md 是 Agent 遵循的地图。

他明确说这是文件结构和索引，不是软件产品——没有安装脚本，没有复杂配置，五分钟就能把文件夹建好，内容以后慢慢填。下载 Obsidian 或搭一个花哨的 Notion 数据库通常是个陷阱：应用会强加自己的专有格式、存储逻辑和界面，这些东西反而给 AI 制造摩擦。

三个语义目录加几个根文件：`notes/` 存事实和主题条目，`people/` 存人和公司的卡片，`projects/` 存项目状态、暂停在哪、下一步是什么；根目录再放 `MEMORY.md`（长期核心信息）、`LEARNINGS.md`（经验教训）、`decisions.md`（选择的审计日志）。

地图为什么叫 CLAUDE.md？因为 Claude Code 会在启动时自动把它加载进 system prompt——你不用命令 Agent 去「读地图」，在你问第一个问题之前它已经知道基本规则了。高级一点的做法是在 CLAUDE.md 里用 @ 路径直接引用核心文件，让那些高层上下文始终在活跃记忆里；但要克制，只给真正需要持续聚焦的东西。

命名也有讲究：不要把不相关的几点倒进 `notes.md`；讲税收政策就建 `tax-policy.md`；用 `ivan-petrov.md`，不要 `note-12.md`。

工作流程是：会话开始，Agent 摄入 CLAUDE.md；你提问，它用地图定位文件、解析、综合出带引用的答案；如果信息不在那里，它报告失败而不是编造。

## 三种结构，一个共同点

把四份材料放在一起，会发现它们在结构上分歧很大，在原则上一致：

Arindam 用一个跨仓库的 MCP 服务器加 Markdown 目录，服务多个 Agent 和多个仓库。Buzzoni 用一个 Obsidian vault 加按 cron 跑的夜班。Bober Smart 用本地几个文件夹加一个 CLAUDE.md 索引。三者的存储介质完全一样——磁盘上可 grep 的 Markdown。

差别在边界和编排：Arindam 关心权限和跨仓库一致性，Buzzoni 关心的是「事前组织」和每天五分钟的人力成本，Bober Smart 关心的是最小可用和「信息不在那里就报告失败」。

而三份材料都在同一个点上收口：目录结构本身没有价值，地图和命名规则才有。Arindam 那句「Agent 不浏览，它们搜索」在这里可以扩成一条更完整的判据：共享记忆成立的标志不是「你有一个文件」，而是「同一个问题在两个不同的地方得到同一个答案，且你改一次，两边都变」。
## 出处

- Karpathy-Style Knowledge Stack: Why I Put Herme，账号 Mr. Buzzoni (@Mr_Buzzoni)，2026-10-23，[X 原文](https://x.com/mr_buzzoni/status/2066904909849440434)
- How I give every coding agent the same memory (，账号 Arindam Majumder 𝕏 (@Arindam_1729)，2026-10-26，[X 原文](https://x.com/arindam_1729/status/2112892916159111359)
- How to Turn Claude Opus 5.5 + Obsidian Into $2，账号 Mr. Buzzoni，2026-10-30，[X 原文](https://x.com/mr_buzzoni/status/2115443090068516935)
- Claude Second Brain & Folder Workflow: The Comp，账号 Bober_smart，2026-11-03，[X 原文](https://x.com/bober_smart/status/2078784709253841039)
