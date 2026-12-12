# 博客分类体系重构（Blog Section Reorganization）· 设计文档

- **状态**：设计已确认（2026-12-12 与用户 brainstorm 后敲定，待实施）
- **作者**：roc（与 dsh 协作）
- **创建日期**：2026-12-12
- **作用范围**：`roc-blog`（Zola 0.23+ + `boring/` 主题 + Cloudflare Pages）

## 1. 背景与目标

`boring/content/blog/` 目前有两套并存的组织方式：

- **23 个内容分区**（已有目录 + `_index.md`）：`ai-agent/`、`cpp/`、`extra/`、`flink/`、`hbase/`、`hdfs/`、`inference-engineering/`、`infra/`、`kafka/`、`linux-is-the-agent/`、`paper-reading/`、`prompt/`、`reading/`、`redis/`、`sicp-with-python/`、`speech/`、`spring/`、`sre/`、`talks/`、`translate/`、`tutorial/`、`weekly/`、`zookeeper/`
  （另有 `sections/` 是分类索引页本身，`prompt/demo/` 是 `prompt/` 的嵌套子分区，均非独立内容分区）
- **181 篇散落在根目录的文章**（`content/blog/*.md`）：没有目录归属，URL 为 `/blog/<slug>/`

全站共 **518 篇文章**：分区内 337 篇 + 根目录 181 篇。

后果：

1. **分类不完整** —— 181 篇文章（占全站 35%）不在任何分类目录下，只能通过根目录列表页和 `tags` 标签页访问。
2. **导航缺失** —— `linux-is-the-agent/`（7 篇）和 `sicp-with-python/`（22 篇）有完整 `_index.md` 却没在 `config.toml` 的 `nav_sections` 登记，对读者等于不存在。已注册的分区是 20 个（`grep -c 'url = "/blog/' config.toml` = 21，含 `sections/` 自身），漏了 2 个。
3. **首页混排** —— 根目录 `_index.md` 按 `date` 排序分页，与 23 个分区的文章混在同一列表里，没有主题聚合视图。
4. **标签体系近义混杂** —— `"架构设计"` / `"架构"` / `"Architecture"`、`"系统设计"` / `"系统设计面试"` 等并存，标签无法承担分类职能。

目标：**让每一篇文章都有明确的分类目录**，分类页与导航栏完整覆盖全站文章，URL 结构统一，且**不破坏任何已有线上 URL**。

## 2. 范围

**In scope**

- 181 篇根目录文章全部移动到 **11 个目标分区**（6 个复用 + 5 个新建），`content/blog/` 根目录不再有文章
- 新建 **5 个**分区目录 + 各自 `_index.md`（含 title / description / paginate_by / sort_by）
- 复用 6 个已有分区：`ai-agent/`、`inference-engineering/`、`paper-reading/`、`prompt/`、`infra/`、`cpp/`
- 为全部 181 篇被移动文章注入 `aliases:` 保留旧 URL `/blog/<slug>/`
- `config.toml` 的 `nav_sections` 重排：新增分组、补注册漏掉的 2 个分区
- 一次性迁移脚本 `scripts/reorganize-sections.mjs`（含显式 `slug → 分区` 映射表，支持 `--dry-run`）
- 验证：`yarn audit`、`yarn test`、`yarn test:site`、本地 `zola build` + 旧 URL 抽查

**Out of scope（明确不做）**

- **合并已有分区** —— `talks/`（48 篇「三笔账」系列）与 `speech/`（39 篇巴菲特演讲集锦）保持独立。虽然名字重叠，但一个是特定写作格式的技术系列、一个是投资智慧选编，合并会让 87 篇文章 URL 变化，收益不抵代价
- **重命名或移动已有分区** —— 现有 23 个内容分区的目录名、URL、`_index.md` 内容一律不动
- **重整 `tags` 标签体系** —— 标签近义问题真实存在，但那是独立的工程，混进来会让本次变更的风险面失控
- **改动模板与构建脚本** —— `build-home-index.mjs` / `build-related-index.mjs` 已正确处理嵌套分区与 `slug`，无需修改（见 §7.1）
- **改动文章正文、标题、摘要** —— 纯文件移动 + frontmatter 注入
- **给文章加 `category` 字段** —— 已被方案取舍排除（见 §5 决策表）

## 3. 目标分类体系

### 3.1 复用已有分区（6 个）

| 分区 | 现有篇数 | 收纳内容 | 迁入数（预估） | 迁入后 |
|---|---|---|---|---|
| `ai-agent/` | 13 | Agent 架构、多智能体、Agent 记忆、Agent 评测、Agent 安全沙箱 | ~24 | ~37 |
| `inference-engineering/` | 19 | LLM 推理优化、Attention、KV Cache、解码参数、训练数据流水线 | ~10 | ~29 |
| `paper-reading/` | 30 | 论文解读 | ~3 | ~33 |
| `prompt/` | 2 | Prompt 工程、上下文工程、提示注入 | ~6 | ~8 |
| `infra/` | 1 | 自托管、Docker 部署、FinOps 成本、云成本 | ~4 | ~5 |
| `cpp/` | 3 | C/C++ 系统编程、Web 极简栈 | ~2 | ~5 |
| **小计** | **68** | | **~49** | **~117** |

复用理由：

- `ai-agent/` 的 `_index.md` 自述为「AI Agent 大系列 3 个子系列 13 篇长文」，边界天然容纳 Agent 主题文章；且已有 `agent-skills-series`（5 篇）与 `ai-agent-series`（3 篇）两个既有子系列
- `inference-engineering/` 有专用 `template: "inference-engineering.html"`，LLM 推理类文章放进去能直接吃到专用渲染
- `paper-reading/` 有专用 `template: "paper-reading.html"`
- `prompt/`、`infra/`、`cpp/` 现存篇数少但语义边界清晰，属"欠填充"状态

### 3.2 新建分区（5 个）

| 分区 | 迁入数（预估） | 收纳内容 | 导航归组 |
|---|---|---|---|
| `system-design/` | ~32 | 系统设计与架构、分布式、记账系列（`*-computed` / `*-measured`） | 软件工程 |
| `ai-tooling/` | ~18 | Harness 工程、Coding Agent 工具链、开源项目源码解读 | AI 工程 |
| `software-craft/` | ~20 | 软件工程方法论、课程笔记、测试与形式化验证、需求工程 | 软件工程 |
| `systems-internals/` | ~24 | Linux 内核与网络、性能调优、JVM、数据库、容器 | 后端与基础设施 |
| `essays/` | ~39 | 随笔、行业思考、投资哲学、生活方式、AI 与人的关系、招聘与面试 | 其他 |
| **小计** | **~133** | | |

**关于预估数字**：上表是按标签聚类做的**规模估计**，用于判断分区是否失衡（避免出现 3 篇或 100 篇的极端分区），**不是最终归置结果**。最终每篇文章落在哪个分区，由 §5.1 映射表逐篇决定；实施后必须满足：

- 6 个复用分区的迁入数合计 + 5 个新建分区的迁入数合计 = **181**
- 没有任何分区最终篇数 < 5（过小的分区应并入语义更近的分区）
- 没有任何分区最终篇数 > 60（过大的分区应考虑再拆）

**关于 `infra/` 与 `systems-internals/` 的边界**：`infra/`（现 1 篇）收**部署与运营侧**的内容——自托管、Docker 部署编排、FinOps 成本治理；`systems-internals/` 收**运行时内部**的内容——Linux 内核机制、网络栈、性能调优、JVM 运行时、数据库引擎。判据是「这是怎么把它跑起来 / 花多少钱」还是「它内部怎么工作」。若实施后 `infra/` 仍不足 5 篇，**并入 `systems-internals/`**（两者都属于"后端与基础设施"导航组），不为此新建分区。

分区总数：迁移前 23 个内容分区 → 迁移后 **28 个**（新增 5 个）。

### 3.3 归置边界的三条判定规则

1. **`talks/` 与 `system-design/` 的边界**：`talks/` 收录全部带 `aliases:` 双条（旧 `/blog/<slug>/` + 过渡态 `/blog/sanbizhang/<slug>/`）的「三笔账」系列，是**特定写作格式**的系列；`system-design/` 收录普通系统设计随笔。格式差异即区分，两者共存。
2. **`ai-agent/` 与 `ai-tooling/` 的边界**：`ai-agent/` 收**方法论与架构**（怎么设计 Agent 系统）；`ai-tooling/` 收**具体工具与实现剖析**（Harness 怎么造、某个 Agent 运行时源码怎么写）。判据是「这篇是在讲怎么设计，还是在讲某个具体工具怎么实现」。
3. **`ai-agent/` 与 `inference-engineering/` 的边界**：前者是 Agent 编排与运行时层面，后者是模型推理与训练层面。评测类文章若评的是 Agent 行为 → `ai-agent/`；若评的是模型输出质量 → `inference-engineering/`。

### 3.4 导航结构（`config.toml` `nav_sections`）

```toml
nav_sections = [
  { name = "分类", url = "/blog/sections/" },
  { name = "公开演讲", url = "/blog/talks/" },
  {
    name = "后端与基础设施",
    children = [
      { name = "Spring 源码",   url = "/blog/spring/" },
      { name = "Redis",         url = "/blog/redis/" },
      { name = "Kafka",         url = "/blog/kafka/" },
      { name = "Flink",         url = "/blog/flink/" },
      { name = "ZooKeeper",     url = "/blog/zookeeper/" },
      { name = "HBase",         url = "/blog/hbase/" },
      { name = "HDFS",          url = "/blog/hdfs/" },
      { name = "C/C++",         url = "/blog/cpp/" },
      { name = "基础设施",      url = "/blog/infra/" },
      { name = "Linux 与系统性能", url = "/blog/systems-internals/" },   # 新增
    ],
  },
  {
    name = "AI 工程",
    children = [
      { name = "AI 推理工程",    url = "/blog/inference-engineering/" },
      { name = "AI Agent 工程", url = "/blog/ai-agent/" },
      { name = "Prompt",        url = "/blog/prompt/" },
      { name = "论文阅读",      url = "/blog/paper-reading/" },
      { name = "AI 工具链",     url = "/blog/ai-tooling/" },            # 新增
    ],
  },
  {
    name = "软件工程",                                              # 新增分组
    children = [
      { name = "系统设计与架构", url = "/blog/system-design/" },        # 新增
      { name = "软件工程方法论", url = "/blog/software-craft/" },       # 新增
    ],
  },
  {
    name = "翻译·演讲·阅读",
    children = [
      { name = "翻译",          url = "/blog/translate/" },
      { name = "演讲",          url = "/blog/speech/" },
      { name = "阅读",          url = "/blog/reading/" },
    ],
  },
  {
    name = "其他",
    children = [
      { name = "SRE",           url = "/blog/sre/" },
      { name = "Weekly",        url = "/blog/weekly/" },
      { name = "Tutorial",      url = "/blog/tutorial/" },
      { name = "Linux 是 Agent 的底层", url = "/blog/linux-is-the-agent/" },  # 补注册
      { name = "SICP Python 版",       url = "/blog/sicp-with-python/" },   # 补注册
      { name = "随笔与思考",    url = "/blog/essays/" },               # 新增
    ],
  },
]
```

导航共 **6 个顶层项**（分类、公开演讲、4 个下拉组）+ **24 个子项**。`config.toml` 中 `url = "/blog/` 的条数从 21 增至 27：新增 5 个新分区 + 补注册 2 个漏掉的分区（`sections/` 索引页本身已在其中）。

分类索引页 `/blog/sections/` 由 `templates/sections.html` 遍历 `blog.subsections` 生成，会自动列出全部 28 个内容分区，无需改模板。

## 4. URL 兼容性策略

### 4.1 问题

文章从 `content/blog/<file>.md` 移到 `content/blog/<section>/<file>.md` 后，URL 从 `/blog/<slug>/` 变为 `/blog/<section>/<slug>/`。181 个旧 URL 会 404。

### 4.2 方案

为每篇被移动文章注入：

```yaml
aliases:
  - "/blog/<旧slug>/"
```

Zola 会为每个 alias 生成一个跳转页。

### 4.3 为什么不选其他方案

| 方案 | 否决理由 |
|---|---|
| 不管 URL | 181 个 404，外链与收录损失。该仓库 git log 已有 3 次 permalink 修复提交（`8b83f82e`、`fc82af4a`、`fa8a9cdc`），团队明确重视 URL 稳定性 |
| `static/_headers` / `_redirects` | 跳转依赖部署平台（Cloudflare Pages 与 GitHub Pages 行为不同）；`aliases:` 是 Zola 原生 frontmatter 字段，**不依赖部署平台**，导出到任何地方都有效 |
| 集中式重定向文件 | 同上，且会与 `static/_headers`（已是 Cloudflare/Netlify 格式）混用两套跳转机制 |

### 4.4 先例

`talks/` 分区 48 篇文章**全部**带 `aliases:`，正是 `sanbizhang/` → `talks/` 迁移时保留旧 URL 的做法（含旧路径与过渡态两条）。本次沿用同一模式，且**只加一条**（旧 `/blog/<slug>/`），因为不存在中间态。

### 4.5 slug 字段的交互

17 篇根目录文章已带显式 `slug:`（如 `2026-12-10-composite-cursor-pagination-order.md` → `slug: "composite-cursor-pagination-order"`）。**Zola 用 `slug` 作为输出目录名，与文件所在目录无关**——移动后这些文章的 URL 是 `/blog/<section>/<slug>/`，旧 `/blog/<slug>/` 由 alias 兜住。迁移脚本必须复用仓库现有的 slug 解析规则（`scripts/lib/parse-frontmatter.mjs` + 与 `build-home-index.mjs` 相同的推导逻辑），**不能只从文件名推导**。

## 5. 关键决策（来自 brainstorm）

| 维度 | 决策 | 理由 |
|---|---|---|
| 目标形态 | 全部收进分区（A） | 分类页、导航、URL 结构完全统一；"可分类但不移动"需要自建模板绕过 Zola 的 section 模型，复杂度更高 |
| 现有分区 | 只增不改（A） | 合并 `talks`+`speech` 会让 87 篇文章 URL 变化，收益不抵代价 |
| 归置方式 | 复用为主 + 新建（A） | 已有分区的专用模板（`inference-engineering.html`、`paper-reading.html`）与系列叙事应被利用；不把独立随笔塞进"系列分区"会破坏其 roadmap 结构 |
| URL 兼容 | 全部补 `aliases:`（A） | 沿用 `talks` 既有做法，不依赖部署平台 |
| 迁移实现 | 脚本 + 显式映射表（A） | 分类是内容判断：实测按标签规则自动匹配，181 篇中 66 篇落空或误配（近义词如 `"架构设计"`/`"架构"`、多标签文章归属歧义）。显式映射表同时是一份可审阅的"分类决策记录" |
| 导航 | 分组 + 分类页兜底（D） | 新分区若不进 `nav_sections` 会"静默隐藏"（AGENTS.md 已警告此坑）；分类索引页 `sections.html` 自动列出全部分区，两者互为兜底 |
| 标签体系 | 本次不动 | 独立工程，混进来会让风险面失控 |

### 5.1 迁移脚本职责

`scripts/reorganize-sections.mjs`，遵循仓库既有一次性迁移脚本惯例（`migrate-tags.mjs`、`seed-section-meta.mjs`、`migrate-toml-to-yaml.mjs`）：

1. 内含显式 `slug → 分区` 映射表（手写、逐篇审阅）
2. 校验映射表完整性：每篇根目录文章必须恰好出现在表中一次，否则报错退出
3. 校验目标分区存在
4. `--dry-run` 模式：只打印将要发生的变更，不写文件
5. 实际执行：对每篇文章
   - 用 `git mv` 等价方式移动（保留 git 历史）
   - 在 frontmatter 注入 `aliases: - "/blog/<旧slug>/"`（已有 `aliases` 则合并，不覆盖）
   - TOML（`+++`）文章转 YAML 后再注入（181 篇根目录文章中有 **3 篇**是 TOML：`code-is-abundant-judgment-is-scarce.md`、`java-double-list-outlier-removal.md`、`attention-and-metacognition.md`）
6. 为新建分区生成 `_index.md`
7. 打印汇总：移动数、按分区分布、注入 alias 数

**关键约束**：脚本必须处理 YAML 与 TOML 两种 frontmatter。181 篇待迁移文章中 3 篇是 TOML（见上），另有 3 个 TOML 的 `_index.md`（`speech/`、`prompt/`、`prompt/demo/`）不属于本次迁移范围，保持原样。脚本对 TOML 文章要转成 YAML 再注入 alias——仓库已有 `scripts/migrate-toml-to-yaml.mjs` 可复用其解析逻辑。

## 6. 数据流与执行顺序

```
[brainstorm 产出映射表]
        ↓
[编写 reorganize-sections.mjs]
        ↓
[--dry-run 跑一遍，人工核对输出]
        ↓
[正式执行：移动 + 注入 aliases + 生成 _index.md]
        ↓
[更新 config.toml 的 nav_sections]
        ↓
[更新 seed-section-meta.mjs 的 titleMap（新增 5 个分区）]
        ↓
[cd boring && yarn build]          # 重建 home-index.json / related-index.json
        ↓
[zola build -o roc-blog --force]    # 输出到 CI 使用的目录
        ↓
[yarn audit]                        # frontmatter 完整性
        ↓
[yarn test]                         # 单元测试
        ↓
[yarn test:site]                    # 集成测试，断言构建产物
        ↓
[抽查旧 URL 是否生成跳转页]
        ↓
[scripts/ci-local.sh 全流程本地复现]
        ↓
[提交]
```

## 7. 实现要点

### 7.1 构建脚本无需修改

已核实 `scripts/build-home-index.mjs` 与 `scripts/build-related-index.mjs`：
- permalink 推导为 `/blog/${section}/${slug}/`，其中 `section` = 相对 `content/blog/` 的目录路径
- `slug` 优先取 frontmatter 的 `slug` 字段，无则用文件名
- `components` 数组为 `['blog', section, slug]`，模板据此渲染面包屑
- 嵌套分区（`prompt/demo/`）已正确处理

文章移动后这两个脚本会自动产出正确的新 URL，**无需改动**。

### 7.2 模板无需修改

- `templates/sections.html`：遍历 `blog.subsections`，新建分区自动出现在分类索引页
- `templates/base.html`：导航完全由 `config.extra.nav_sections` 驱动，改 `config.toml` 即可
- `templates/section.html` / `page.html`：通用模板，`paginate_by` 与 `sort_by` 由分区 `_index.md` 控制

### 7.3 新分区 `_index.md` 的内容约定

参考现有分区的写法（如 `ai-agent/_index.md`）：

```yaml
---
title: "系统设计与架构"
description: "系统设计与架构随笔——分布式、一致性、限流、缓存、扩展性，每篇把「大概是这么多」的判断算成具体的数。"
paginate_by: 20
sort_by: "date"
---
```

约束（来自 AGENTS.md）：
- `_index.md` **不得**包含 `taxonomies` 字段（`zola build` 会报 `unknown field taxonomies`）
- 分节级标签如需记录，放 `extra`（惰性元数据，不渲染）
- `description` 长度 80–160 字符

### 7.4 根目录 `_index.md` 的处理

移动完成后 `content/blog/` 根目录只剩 `_index.md`。它的 `paginate_by: 20` + `sort_by: "date"` 仍然生效——但它列出的将是**全部分区文章**（Zola 的 section 页面会包含子分区内容），首页/归档行为不变，无需改动。

### 7.5 `seed-section-meta.mjs` 的 `titleMap`

该脚本的 `titleMap` 覆盖了 16 个分区。新增 5 个分区后应补齐，否则将来用该脚本处理分区时会回退到目录名当标题。

## 8. 错误处理与验证

### 8.1 脚本自身的保护

- 映射表覆盖不全 → 报错退出，列出未归置的文件，不做部分迁移
- 某文章已在目标分区且已带正确 alias → 跳过（幂等，支持重跑）
- frontmatter 解析失败 → 报错退出并指名文件
- `--dry-run` 输出必须包含每个文件的源路径与目标路径，供人工核对

### 8.2 迁移后的验证清单

| 检查项 | 命令 / 方法 | 期望 |
|---|---|---|
| 根目录清空 | `ls boring/content/blog/*.md` | 只有 `_index.md` |
| 分区数正确 | `find boring/content/blog -mindepth 2 -name '_index.md'` | 30 个（含 `sections/` 与 `prompt/demo/`），其中内容分区 28 个 |
| frontmatter 完整 | `cd boring && yarn audit` | 无 error |
| 单元测试 | `cd boring && yarn test` | 全绿 |
| 集成测试 | `cd boring && zola build -o roc-blog --force && yarn test:site` | 全绿 |
| alias 生效 | 构建产物中查 `roc-blog/blog/<旧slug>/index.html` | 181 个旧 URL 均有跳转页（已有 `aliases:` 的文章不重复注入） |
| 新 URL 正常 | 构建产物中查 `roc-blog/blog/<section>/<slug>/index.html` | 文章数与迁入数一致 |
| 文章总数不变 | `find boring/content/blog -name '*.md' ! -name '_index.md' | wc -l` | 518（迁移前） |
| 导航完整 | `grep -c 'url = "/blog/' boring/config.toml` | 27 条 |
| 分类页完整 | `roc-blog/blog/sections/index.html` 含全部 28 个内容分区卡片 | 是 |
| 首页无 404 链接 | `yarn test:site` 已断言 drafts 不进索引 | 通过 |
| 全流程 | `bash scripts/ci-local.sh`（仓库根） | 退出码 0 |

### 8.3 回滚方案

迁移脚本使用 `git mv`，全部变更在 git 中可见。若验证失败：

```bash
git reset --hard HEAD   # 或 git checkout -- .
```

未提交前可安全回滚。提交后用 `git revert`。

## 9. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 181 篇 URL 变更 | SEO 权重流失 | 全部注入 `aliases:`（§4） |
| 映射表判断错误，文章落在不合适的分区 | 分类质量下降 | 映射表逐篇审阅；`--dry-run` 输出人工核对；分类决策记录随脚本入库 |
| 遗漏某篇文章的 alias | 该文章旧 URL 404 | 脚本自动注入，无人工遗漏可能；验证清单 §8.2 逐项核对 |
| 新分区与已有分区语义重叠 | 读者困惑 | §3.3 的三条边界规则写入脚本注释与本文档 |
| `tags` 与新分区语义脱节 | 标签页与分类页不一致 | 本次不动标签体系（Out of scope）；分类以分区为准 |
| 导航项过多（24 个子项） | 导航拥挤 | 已按 5 个语义分组归并（后端与基础设施 / AI 工程 / 软件工程 / 翻译·演讲·阅读 / 其他），移动端抽屉分组展示（`base.html` 已支持） |

## 10. 交付物清单

1. `docs/superpowers/specs/2026-12-12-blog-section-reorganization-design.md` —— 本文档
2. `scripts/reorganize-sections.mjs` —— 迁移脚本（含显式映射表，支持 `--dry-run`）
3. `boring/content/blog/{system-design,ai-tooling,software-craft,systems-internals,essays}/_index.md` —— 5 个新分区索引（新建分区为 5 个，不是 4 个）
4. 181 篇被移动文章（位置 + `aliases:`）
5. `boring/config.toml` —— `nav_sections` 重排
6. `boring/scripts/seed-section-meta.mjs` —— `titleMap` 补 5 项
7. 实施计划文档（由 writing-plans 产出）

## 11. 不变式（实施后必须成立）

1. `content/blog/` 根目录**只有** `_index.md`，无文章文件
2. **每一篇文章**都位于某个分区目录内，且该分区的 `_index.md` 存在
3. **每一篇文章**都带 `aliases:` 包含其旧 URL `/blog/<slug>/`
4. **每一个分区**都在 `config.toml` 的 `nav_sections` 中登记
5. 全站文章总数不变（迁移前 = 迁移后）
6. 所有**已有** URL（迁移前 518 篇文章的 URL）保持可访问
7. `yarn audit`、`yarn test`、`yarn test:site`、`scripts/ci-local.sh` 全绿
