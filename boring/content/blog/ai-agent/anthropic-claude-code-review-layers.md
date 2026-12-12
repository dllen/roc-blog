---
title: "代码评审：Anthropic 的七层关卡与收敛"
date: 2026-12-02
description: "Anthropic 把代码评审拆成七道关卡，目标定成「一个人就能合并，且回滚率不升」。但他们踩到一个坑：agent 写、agent 审会互相喂，有个 PR 一夜来回改了 50 多轮。我用合成仓库复现这个机制：在该组参数下，整文件复审结束时被标记的行 80% 是循环前的旧材料；diff-only 降到 0%。"
tldr: "评审的瓶颈不是读不完，是复审的输入里旧材料占多数。合成演示里（该组参数下），整文件复审结束时被标记行 80% 是循环前的旧材料；diff-only 为 0%。另附真实仓库的同构测量：我这边 0/54 落在返工自己的产出上。"
keywords: ["代码评审 收敛", "agent 互相审自己", "diff-only 复审", "git blame 旧代码", "七层关卡 评审"]
taxonomies:
  tags: ["AI Agent", "代码质量", "工程实践", "Anthropic"]
extra:
  update_date: 2026-12-02
aliases:
  - "/blog/anthropic-claude-code-review-layers/"
---

代码评审在 agent 时代撞上了一个算术问题：Claude 写了 Claude Code 自身约 90% 的代码。同一时期，Anthropic 主仓（Claude Code 另有独立仓库）每天落地的改动，从今年 5 月的约 2,500 个涨到 9 月的 30,000 个以上。逐行读 diff 这件事，在这个量级上已经不可能完成。

Anthropic 的工程博客《How the Claude Code team does code review》给了一份完整答案。他们还把过程中最难堪的一段写了出来：评审器和 agent 作者曾经互相喂，有个 CLI PR 一夜之间来回改了五十多轮，最后被人手动掐掉。

这篇讲三件事：他们怎么布置这道防线、那个「互相喂」的坑是怎么量出来的，以及我在自己仓库上复现这个机制得到的数字——以及一个反例。

## 他们怎么布置这道防线（要点归纳）

原文的做法可以压成一句话：**把「读」这件事从人手里拿走，只把需要判断的部分留给人，然后用回滚率当护栏，证明成本没被搬到别处。**

护栏这条是核心。评审省下的时间如果转头花在修坏代码上，等于没省，只是换了个地方花。所以他们用两组指标互相制衡：人的时间（每个 PR 的人工批准数、评论条数、等待人工处理的时长）和后果（回滚率、事故率）——后者一涨就说明时间只是被搬走了。

具体是七层叠加的关卡：PR 前的可执行验证、每个 PR 上先跑一遍 AI 评审、能阻断合并的安全评审、lint 与测试、按改动风险分级的人工审批、merge queue 与特性开关，以及第 7 层——最快的检测与回滚。原文正文按 1–7 编号，官方插图的图注却写「六层检查，回滚垫在底下」（six layers of checks, with rollback under them）；这两处说的是同一件事，回滚是六层之下的兜底，不是并列的一层。评审的时机也跟着变了，不再是流程末尾的一道闸，而是像拼写检查那样在写的时候持续跑。

两个细节值得记一下。一是 **agent 的批准不算人工批准**：PR 若是 agent 写的，运行它的人始终算在必需的评审人里，而且一次批准只对那一个 commit 有效。二是他们的 AI 评审会把发现交给另一组 agent 投票，票数不够就丢掉，纯样式与清理类的直接过滤掉——这套过滤器在自己的 PR 上做过 A/B。官方给的对照是拿到实质评审意见的内部 PR 从 16% 涨到 54%。

分级看的是改动不是作者，但有些路径无论风险等级都要人：owner 标记的敏感路径，以及任何 CI workflow 文件。

## 那个坑：agent 审 agent

这是原文最有价值的一段，因为它是失败记录。agent 作者和 agent 评审者可以无限互相折腾，官方有个 CLI PR 一夜跑了五十多轮才被人停掉。他们对反复被标记的行跑了 `git blame`，得到：

> 约 59% 是第一轮就存在的代码。

也就是说评审器很少找到新 bug，只是每轮多翻出几个旧的。改法是四条：三轮之后要求作者重新评估方案、后续只审新增的 diff、按 bug 的「类」批量修、不重复报已报过的问题。改完的对照：一轮评审加修复后即过的 PR 比例 65%→78%，需要五轮以上的从 8.9% 降到 1.5%，平均轮次 2.08→1.32。（这三组前后对比只出现在官方原文，转发到 X 的改写版删掉了。）

## 实测一：整文件复审把旧积压反复摆上桌

那 59% 是「评审同一份材料多轮」的必然结果，还是评审器的固有毛病？我在一个合成仓库上把两种复审策略跑了一遍。

设定：文件里有 30 个预先存在的待办标记。每一轮，作者只修掉被标出的两处（修不全是常态），同时新写一行带标记的代码。两种策略跑同一段历史：

- **整文件复审**：每轮扫整个文件；
- **diff-only 复审**：第一轮扫全量（和官方一样），之后只审这一轮新加的行。

```python
"""Whole-file re-review drifts toward old code; diff-only re-review does not.

Synthetic repo, identical history for both policies.  Each round the author
fixes only PART of what was flagged (fixes are never complete) and adds one
line carrying a fresh TODO.  At the end, `git blame` tells us whether the
still-flagged lines predate the loop or were written by the loop itself.

No network, no clock: output is byte-identical on every run.
"""
import subprocess
import tempfile
from pathlib import Path

FLAG = "TODO"
OLD_GAPS = 30
ROUNDS = 5
FIX_PER_ROUND = 2


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args],
                          check=True, capture_output=True, text=True).stdout


def commit(repo, msg):
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", msg)
    return git(repo, "rev-parse", "HEAD").strip()


def flagged_all(text):
    return [i for i, l in enumerate(text.splitlines(), 1) if FLAG in l]


def blame(repo, name, rev):
    out = git(repo, "blame", "--line-porcelain", rev, "--", name)
    m = {}
    for line in out.splitlines():
        p = line.split(" ")
        if len(p) == 3 and len(p[0]) == 40 and all(c in "0123456789abcdef" for c in p[0]):
            m[int(p[2])] = p[0]
    return m


def fresh_lines(repo):
    """Line numbers added or changed by HEAD."""
    diff = git(repo, "diff", "-U0", "HEAD~1", "HEAD")
    nums = []
    for line in diff.splitlines():
        if line.startswith("@@"):
            new = line.split("+")[1].split("@@")[0].strip()
            start = int(new.split(",")[0])
            count = int(new.split(",")[1]) if "," in new else 1
            nums.extend(range(start, start + count))
    return nums


def run(mode):
    with tempfile.TemporaryDirectory() as d:
        repo = Path(d)
        git(repo, "init", "-q")
        git(repo, "config", "user.email", "demo@example.invalid")
        git(repo, "config", "user.name", "demo")

        (repo / "app.py").write_text(
            "\n".join(f"def f{i}():\n    # TODO: old gap {i}\n    return {i}"
                      for i in range(OLD_GAPS)) + "\n", encoding="utf-8")
        base = commit(repo, "base: code written before the loop")

        for r in range(1, ROUNDS + 1):
            text = (repo / "app.py").read_text()
            if r == 1 or mode == "whole-file":
                targets = flagged_all(text)
            else:
                fresh = set(fresh_lines(repo))
                targets = [i for i in flagged_all(text) if i in fresh]

            lines = text.splitlines()
            for i in targets[:FIX_PER_ROUND]:
                lines[i - 1] = lines[i - 1].replace(FLAG, "DONE")
            lines += ["def g%d():" % r, "    # TODO: fresh gap %d" % r, "    return 0"]
            (repo / "app.py").write_text("\n".join(lines) + "\n", encoding="utf-8")
            commit(repo, "round %d: fix flagged items" % r)

        final = (repo / "app.py").read_text()
        if mode == "whole-file":
            flags = flagged_all(final)
        else:
            fresh = set(fresh_lines(repo))
            flags = [i for i in flagged_all(final) if i in fresh]

        b = blame(repo, "app.py", "HEAD")
        old = sum(1 for n in flags if b.get(n) == base)
        return old, len(flags) - old


def main():
    print("policy      flagged  old(pre-loop)  loop-written  old share")
    print("----------  -------  -------------  ------------  ---------")
    res = {}
    for mode in ("whole-file", "diff-only"):
        old, churn = run(mode)
        res[mode] = (old, churn)
        tot = old + churn
        share = f"{100.0 * old / tot:.0f}%" if tot else "-"
        print(f"{mode:10}  {tot:7d}  {old:13d}  {churn:12d}  {share:>9}")
    print()
    for mode in ("whole-file", "diff-only"):
        old, churn = res[mode]
        tot = old + churn
        share = 100.0 * old / tot if tot else 0
        label = "whole-file re-review" if mode == "whole-file" else "diff-only  re-review"
        print(f"{label}: {share:.0f}% of what it flags predates the loop")


if __name__ == "__main__":
    main()
```

```text
policy      flagged  old(pre-loop)  loop-written  old share
----------  -------  -------------  ------------  ---------
whole-file       25             20             5        80%
diff-only         1              0             1         0%

whole-file re-review: 80% of what it flags predates the loop
diff-only  re-review: 0% of what it flags predates the loop
```

整文件复审最后标出的 25 行里，20 行是循环开始之前就写下的，占 80%。diff-only 只标 1 行，而且是循环自己刚写的。

这个演示说明的是**机制**：同一份输入反复过审，旧材料就会在被标记集合里占多数。官方把 59% 归到这个机制上，并且承认有一部分是他们自己造成的——他们习惯了默认跑好几轮，因为每一轮总能抓到点新东西。演示是把这套机制放大，不是复算那个 59%：整文件复审每一轮都把所有还没修的旧材料重新摆上桌，而每轮只新增一处。旧积压远大于新增，被标记集合里旧材料始终过半——占比会随轮数逐轮下降（96.6% → 80%），但到了第 5 轮结束仍占 80%。官方那条「只看 diff」的改法，直接作用在这个机制上：它把旧积压移出扫描范围，标记集合里就只剩新增。

那个 80% 是这组参数下的产物，不是通用规律：把轮数换掉，同一段脚本跑 3 轮是 88.9%，10 轮是 50%，20 轮降到 0%——每轮修掉两处旧缺口，轮数越多，原始积压被啃得越干净，旧材料占比自然越低。结论落在机制上，不落在这个数上。

## 实测二：为什么我的仓库没出现这个坑

我在自己的博客仓库上做了同构测量。这个仓库有过四轮针对同一批文章的自动化清理返工，每轮一个 commit，正好构成一个「扫描器标记、返工轮次改写被标记行」的循环。

口径：只看被两轮以上触及的 46 个文件；对每一轮的改写行，取改写**前**的内容（也就是被标记的材料），用 `git blame` 查这段材料最后是谁写的。

| 分类 | 含义 | 实测（2026-12-02 快照） |
|---|---|---|
| 返工自己的产出 | 同一文件更早一轮写下的内容 | 0 / 54 = 0% |
| 不是这批返工写的 | blame 指向循环之外的提交 | 54 / 54 = 100% |

结果是 0%。这四轮改的 54 行里，没有一行是同一文件更早一轮写下的内容——`git blame` 只能证明「不是这批返工写的」，不能证明「从未被任何一轮读过」。

原因是两个循环的形状不同。Anthropic 那个循环是**同一个 PR 上的作者与评审者往复**——每轮的输入就是上一轮的输出，被标记的旧代码天然占多数。我这个循环是**对语料的分区扫描**——218 个被触及的文件里只有 46 个跨轮重叠，每轮要处理的文件集基本不同。

所以那个坑来自「同一份输入反复过审」这个形状。把评审对象切成大部分不重叠的批次，触发它的条件就不在了。这条对打算照搬「三轮上限」的团队有用：如果你的评审本来就是对不同 PR 各审一轮，那把上限设成三没什么意义；按这组数据看，风险更集中在被反复过审的那批改动上。

## 时效校正：官方文档补充了博客没写的三条

博客写于 2026-10-15，到这篇成稿的一个多月里产品状态有变化。我按 2026-12-02 的官方文档逐条核了一遍：

- **可用范围比「正式可用」这四个字窄。** 博客的原意是这个服务已在 Team 与 Enterprise 计划上正式可用（原文写作 now generally available on Team and Enterprise plans）。当前文档把边界写得更细：启用 Zero Data Retention 或 HIPAA 配置的组织**不能**用，也不在 BAA 覆盖范围内；使用客户自管加密密钥（CMEK）的组织还不能用。
- **本地版读的文件不一样。** 博客说「另有一个轻量本地版本 `/code-review`」。本地版确实任何计划都能跑，但它**只读 CLAUDE.md，不读 REVIEW.md**——REVIEW.md 只对 GitHub 上的托管服务生效。博客的采纳清单让你建 REVIEW.md，如果你只用本地命令，那份文件根本不起作用。
- **评审规则不能被被评审的 PR 自己改。** 托管服务从 PR 的基线分支或默认分支读 REVIEW.md，**绝不从 PR 自己的改动读**。文档如此规定；这样做的效果是，检查的规则没法被被检查的改动改掉。

两点补充。一是 PR Steward（同样限 Team/Enterprise）：它针对评审意见、失败检查、合并冲突自动推 commit，但设计上不批准也不合并。二是 `/code-review` 能把发现发到 GitLab merge request，走 `glab` CLI，需要 v2.1.257 以上。

## 它不解决什么

- **没有熔断。** 官方自己说，回滚率或事故率上升时，还没有机制自动收紧审批要求。他们说团队想在更多代码进入「零人工合并」之前先要这个东西。
- **产品承诺就是不批准。** Code Review 只发发现，最终批准权归人；他们自己的仓库更进一步，让 owner 决定哪些低风险改动可以纯自动合并。
- **REVIEW.md 有硬上限。** 最多 include 8 个文件、合并后不超过 150,000 字节。子目录里的 REVIEW.md 不会被采用的条件是目录名**整词命中**一份名单（`test`、`tests`、`__tests__`、`fixtures`、`examples`、`generated`、`vendor`、`node_modules` 等）——`Tests` 命中，`integration-tests` **不**命中。
- **Deep 档很贵。** 只有「漏一个 bug 的代价高于评审耗时」才值得开。

这套流程解决的是「有限人力怎么审大量改动」。它不解决「该不该做这个改动」——官方把方向、品味和范围留给人，那部分由人判断。

## 出处

- 原文：[How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/)，Addy Osmani、Morgan Westlee Lunt、Qing Wang（Anthropic），2026-10-15
- 官方文档（2026-12-02 核对）：[Code Review](https://code.claude.com/docs/en/code-review)、[本地 /code-review](https://code.claude.com/docs/en/code-review-local)、[定制 REVIEW.md](https://code.claude.com/docs/en/code-review-customize)、[PR Steward](https://code.claude.com/docs/en/pr-steward)、[功能可用性](https://code.claude.com/docs/en/feature-availability)
- 相关阅读：验证回路的四个层次见 [软件工厂的四个验证回路](/blog/safe-software-factory-verification-loops/)；评审清单的工程化见 [Agent token 优化的评审清单](/blog/agent-token-optimization-review-checklist/)
- 许可：[Terms of Use](https://claude.dev/terms) 第 2 条规定站点内容归 Anthropic 所有，仅允许阅读、分享链接与带署名短引，不得复制或再发布。本文的构成是：对官方做法与那次失败记录的**要点归纳**（含一段块引用、少量内联短语引用与少量数字）、我自己的两组实测、以及按当前文档做的时效校对。未复制原文插图，未逐段翻译或成篇转述。需要完整论述请看原文。

*原文：Addy Osmani, Morgan Westlee Lunt, Qing Wang, "How the Claude Code team does code review"*
*[claude.dev/blog/solving-code-review-at-anthropic](https://claude.dev/blog/solving-code-review-at-anthropic/)*
