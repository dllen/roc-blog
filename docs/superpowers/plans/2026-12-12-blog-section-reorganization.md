# 博客分类体系重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `boring/content/blog/` 根目录下 181 篇散落文章全部移入 23 个已有分区与 5 个新建分区，让每篇文章都有明确的分类目录，同时保留全部既有 URL。

**Architecture:** 一次性迁移脚本 `boring/scripts/reorganize-sections.mjs` 承担全部机械工作：读取一份**显式的 `文件名 → 分区` 映射表**，逐篇移动文件、向 frontmatter 注入 `aliases:` 保留旧 URL、为新建分区生成 `_index.md`。脚本支持 `--dry-run` 先出变更预览，且**校验映射表覆盖全部 181 篇**，覆盖不全即报错退出、不做部分迁移。分类决策本身（哪篇归哪个分区）以映射表的形式随脚本入库，成为可审阅、可回溯的分类决策记录。

**Tech Stack:** Node.js 22 原生 `node:test` 测试运行器 · Zola 0.23+ · YAML frontmatter（`---`）与 TOML（`+++`）双格式 · 无新增依赖

**设计文档:** `docs/superpowers/specs/2026-12-12-blog-section-reorganization-design.md`

---

## 实施前必读：三个已核实的硬约束

这三条是实施中的硬约束，**不是建议**。它们由现有代码与测试决定，绕不过去。

### 约束 1：`paper-reading.html` 模板硬编码了 30 个 slug

`boring/templates/paper-reading.html` 用三组硬编码 slug 数组渲染落地页：

```tera
{% set methodology_slugs = ["paper-reading-best-practices"] %}
{% set classic_slugs = ["transformer-explained-in-detail", ... ] %}   {# 8 个 #}
{% set recent_slugs = ["ai-stories-for-everyone", ... ] %}            {# 21 个 #}
```

模板内层才是 `{% for page in section.pages %}`，靠 `page.slug == slug` 匹配。**后果**：任何移入 `paper-reading/` 的新文章，都**不会**出现在该落地页上，除非同步编辑模板的 slug 数组。

同时 `boring/tests/site-output.test.mjs` 有四条断言锁死了数字：

```javascript
assert.equal(sectionCards.length, 30);                                    // 'paper-reading landing exposes data-section=paper-reading on every article card'
assert.equal(methodologyGroup.querySelectorAll('a.section-card[href]').length, 1, 'methodology group must list 1 paper');
assert.equal(classicGroup.querySelectorAll('a.section-card[href]').length, 8, 'classic group must list 8 papers');
assert.equal(recentGroup.querySelectorAll('a.section-card[href]').length, 21, 'recent group must list 21 papers');
```

**决策**：本次**不向 `paper-reading/` 迁入任何文章**。它是一个有专属模板与专属叙事的「论文系列」，保持 30 篇不变。这样模板与测试零改动，风险最低。若日后确需迁入，必须同步改模板 slug 数组 + 这 4 处断言。

### 约束 2：`site-output.test.mjs` 锁死了导航分组数与子项数

```javascript
assert.equal(groupTriggers.length, 4, 'four group triggers must be present (后端/AI/翻译/其他)');
assert.equal(dropdownPanels.length, 4, 'each group must render a dropdown panel');
assert.equal(dropdownItems.length, 19, 'all 19 grouped sections must be reachable as dropdown children');
```

设计文档新增了「软件工程」分组 → 分组数变 5，子项数变 21。这两条断言**必须同步更新**，否则 `yarn test:site` 失败。

### 约束 3：`inference-engineering.html` 是动态的，`sections.html` 也是动态的

```tera
{# templates/inference-engineering.html #}
{% set posts = section.pages %}      {# 全量遍历，迁入文章自动出现 #}

{# templates/sections.html #}
{% for subsection_path in blog.subsections %}   {# 全量遍历，分类索引页自动覆盖 #}
```

**决策**：向 `inference-engineering/` 迁入文章是安全的，无需改模板。分类索引页也自动覆盖新分区。

### 修正后的分区表

| 分区 | 现有 | 迁入 | 迁入后 | 模板是否需改 |
|---|---|---|---|---|
| `ai-agent/` | 13 | ~24 | ~37 | 否 |
| `inference-engineering/` | 19 | ~10 | ~29 | 否（动态） |
| `paper-reading/` | 30 | **0** | 30 | **否（约束 1）** |
| `prompt/` | 2 | ~6 | ~8 | 否 |
| `infra/` | 1 | ~4 | ~5 | 否 |
| `cpp/` | 3 | ~2 | ~5 | 否 |
| `system-design/`（新建） | 0 | ~32 | 32 | 否 |
| `ai-tooling/`（新建） | 0 | ~18 | 18 | 否 |
| `software-craft/`（新建） | 0 | ~20 | 20 | 否 |
| `systems-internals/`（新建） | 0 | ~24 | 24 | 否 |
| `essays/`（新建） | 0 | ~37 | 37 | 否 |

合计迁入 181 篇。

---

## 文件结构

| 文件 | 动作 | 职责 |
|---|---|---|
| `boring/scripts/lib/section-mapping.mjs` | 创建 | 映射表与新分区元数据的**独立数据模块**，供脚本与测试共用 |
| `boring/scripts/lib/section-mapping.test.mjs` | 创建 | 映射表完整性测试：覆盖全部根目录文章、无重复、无未知分区 |
| `boring/scripts/reorganize-sections.mjs` | 创建 | 迁移脚本：移动文件、注入 alias、生成 `_index.md`、`--dry-run` |
| `boring/scripts/reorganize-sections.test.mjs` | 创建 | 脚本的单元测试（临时目录，不碰真实内容） |
| `boring/content/blog/{system-design,ai-tooling,software-craft,systems-internals,essays}/_index.md` | 创建 | 5 个新分区索引 |
| `boring/config.toml` | 修改 | `nav_sections` 重排 |
| `boring/scripts/seed-section-meta.mjs` | 修改 | `titleMap` 补 5 个新分区 |
| `boring/tests/site-output.test.mjs` | 修改 | 导航分组数 4→5、子项数 19→21 |
| `boring/tests/section-coverage.test.mjs` | 创建 | 把「每篇文章都有分类目录」变成可执行断言 |
| `boring/package.json` | 修改 | `test:site` 加入新测试 |
| `AGENTS.md` / `CLAUDE.md` | 修改 | 同步内容结构说明 |

**为什么映射表单独放 `lib/`**：`scripts/lib/` 下已有 `parse-frontmatter.mjs`、`audit-frontmatter.mjs` 等共享模块，测试用 `node --test scripts/*.test.mjs scripts/lib/*.test.mjs` 收集。映射表放独立模块，脚本可以 `import`，测试可以直接断言其内容，不必启动子进程。

---
## Task 1: 建立映射表数据模块与它的完整性测试

映射表是整个迁移的**单一事实来源**。先把它单独建起来并测其完整性，后面所有任务都依赖它。

**Files:**
- Create: `boring/scripts/lib/section-mapping.mjs`
- Create: `boring/scripts/lib/section-mapping.test.mjs`

- [ ] **Step 1: 写失败的测试**

创建 `boring/scripts/lib/section-mapping.test.mjs`：

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTICLE_SECTIONS, NEW_SECTIONS, EXISTING_TARGETS, ALL_TARGETS } from './section-mapping.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const blogRoot = resolve(__dirname, '../../content/blog');

function rootArticles() {
    return readdirSync(blogRoot)
        .filter((n) => n.endsWith('.md') && n !== '_index.md');
}

test('mapping covers every root-level article exactly once', () => {
    const onDisk = rootArticles().sort();
    const inTable = Object.keys(ARTICLE_SECTIONS).sort();

    const missing = onDisk.filter((f) => !inTable.includes(f));
    const extra = inTable.filter((f) => !onDisk.includes(f));

    assert.deepEqual(missing, [], 'every root article must appear in the mapping table');
    assert.deepEqual(extra, [], 'the mapping table must not reference missing files');
    assert.equal(inTable.length, new Set(inTable).size, 'the mapping table must not list a file twice');
});

test('every mapping target is a known section', () => {
    const unknown = Object.values(ARTICLE_SECTIONS).filter((s) => !ALL_TARGETS.includes(s));
    assert.deepEqual(unknown, [], 'all targets must be declared sections');
});

test('new sections declare the metadata the index file needs', () => {
    for (const [name, meta] of Object.entries(NEW_SECTIONS)) {
        assert.ok(meta.title, name + ' needs a title');
        assert.ok(meta.description, name + ' needs a description');
        assert.ok(meta.description.length >= 80 && meta.description.length <= 160,
            name + ' description must be 80-160 chars, got ' + meta.description.length);
        assert.equal(meta.paginate_by, 20, name + ' paginate_by should be 20');
    }
});

test('existing targets are all real directories that already have an _index.md', () => {
    for (const name of EXISTING_TARGETS) {
        const dir = join(blogRoot, name);
        assert.ok(readdirSync(dir).includes('_index.md'), name + ' must already have an _index.md');
    }
});

test('no section ends up empty or absurdly large', () => {
    const counts = {};
    for (const section of Object.values(ARTICLE_SECTIONS)) {
        counts[section] = (counts[section] || 0) + 1;
    }
    for (const name of Object.keys(NEW_SECTIONS)) {
        const existing = readdirSync(join(blogRoot, name)).filter((n) => n.endsWith('.md') && n !== '_index.md').length;
        const total = existing + (counts[name] || 0);
        assert.ok(total >= 5, name + ' would end up with only ' + total + ' articles');
        assert.ok(total <= 60, name + ' would end up with ' + total + ' articles, too many');
    }
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd boring && node --test scripts/lib/section-mapping.test.mjs`
Expected: FAIL with `Cannot find module './section-mapping.mjs'`

- [ ] **Step 3: 用空的映射表建模块骨架**

创建 `boring/scripts/lib/section-mapping.mjs`：

```javascript
// The single source of truth for the blog reorganization.
//
// ARTICLE_SECTIONS maps a root-level article filename to the section it
// belongs to. Every root-level file must appear exactly once -- the
// reorganization script refuses to run otherwise, so a forgotten article
// cannot silently vanish from the taxonomy.
//
// The table is hand-authored on purpose. Tags are too noisy to classify
// mechanically (measured: 66 of 181 articles fell through a tag-rule
// classifier), and an explicit table doubles as the record of why each
// article sits where it does.
//
// Boundaries between the ambiguous pairs:
//   talks/                  the "three ledgers" series -- a writing format, not a topic
//   system-design/          ordinary system-design essays
//   ai-agent/               how to design an agent system (method and architecture)
//   ai-tooling/             how a specific tool is implemented (Harness, runtimes)
//   ai-agent/               agent orchestration and runtime concerns
//   inference-engineering/  model inference and training concerns

export const ARTICLE_SECTIONS = {
};

export const NEW_SECTIONS = {
};

export const EXISTING_TARGETS = [
    'ai-agent',
    'inference-engineering',
    'prompt',
    'infra',
    'cpp',
];

export const ALL_TARGETS = [...EXISTING_TARGETS, ...Object.keys(NEW_SECTIONS)];
```

- [ ] **Step 4: 运行测试确认失败原因正确**

Run: `cd boring && node --test scripts/lib/section-mapping.test.mjs`
Expected: FAIL — 第一个测试报 `every root article must appear in the mapping table` 且列出 181 个缺失文件；`new sections` 测试报 description 为空

- [ ] **Step 5: 产出映射表**

逐篇审阅 181 篇文章的标题与标签，填入 `ARTICLE_SECTIONS`。归置时按下列规则：

**边界判定（拿不准时按此顺序问）**
1. 讲的是「怎么把某个系统设计出来」→ `system-design/`；讲的是「某个具体产品的源码/实现剖析」→ `ai-tooling/` 或 `systems-internals/`
2. 讲的是「Agent 系统怎么设计/怎么编排/怎么评测」→ `ai-agent/`；讲的是「模型怎么推理/怎么训练/注意力怎么算」→ `inference-engineering/`
3. 讲的是「怎么部署/怎么运维/花多少钱」→ `infra/`；讲的是「运行时内部怎么工作」→ `systems-internals/`
4. 讲的是「方法论/工程习惯/质量保障/课程笔记」→ `software-craft/`
5. 讲的是「提示词怎么写/上下文怎么组织」→ `prompt/`
6. C/C++ 系统编程 → `cpp/`
7. 行业思考、投资哲学、生活方式、成长方法、招聘面试 → `essays/`

**已知边界清单**（按标题直接归位）：
- `talks/` 的 48 篇「三笔账」系列**不迁入**，它们已带 `aliases:` 且自带格式标识
- `paper-reading/` **不迁入任何文章**（约束 1）
- 投资哲学类（巴菲特/林园/段永平/哲学随笔）→ `essays/`
- 招聘面试类 4 篇（`ai-interview-*`）→ `essays/`
- 3 篇 TOML 文章中：`code-is-abundant-judgment-is-scarce.md` → `essays/`；`attention-and-metacognition.md` → `essays/`；`java-double-list-outlier-removal.md` → `software-craft/`

同时填入 `NEW_SECTIONS`：

```javascript
export const NEW_SECTIONS = {
    'system-design': {
        title: '系统设计与架构',
        description: '系统设计与架构随笔——分布式、一致性、限流、缓存与扩展性，每篇把「大概是这么多」的判断算成具体的数，并写清它算不了什么。',
        paginate_by: 20,
    },
    'ai-tooling': {
        title: 'AI 工具链',
        description: 'AI 编码工具链的工程剖析——Harness 设计、Coding Agent 运行时、Skills 体系与开源项目源码解读，看的是工具本身怎么造出来。',
        paginate_by: 20,
    },
    'software-craft': {
        title: '软件工程方法论',
        description: '软件工程的方法与手艺——架构演进、需求变更、测试与形式化验证、发布运维，以及生成式软件工程课程的全部笔记与实验记录。',
        paginate_by: 20,
    },
    'systems-internals': {
        title: 'Linux 与系统性能',
        description: '运行时内部机制——Linux 内核与网络栈、内存与 PageCache、NUMA、I/O 多路复用、JVM 调优、数据库引擎与容器网络。',
        paginate_by: 20,
    },
    essays: {
        title: '随笔与思考',
        description: '不急着给结论的那些文字——行业变迁、投资哲学、工程师成长、AI 与人的关系，以及写作与表达本身的练习。',
        paginate_by: 20,
    },
};
```

- [ ] **Step 6: 运行测试确认全部通过**

Run: `cd boring && node --test scripts/lib/section-mapping.test.mjs`
Expected: PASS — 5 tests pass, 0 fail

- [ ] **Step 7: 核对篇数分布**

Run:
```bash
cd boring && node -e "
import('./scripts/lib/section-mapping.mjs').then(m => {
  const c = {};
  for (const s of Object.values(m.ARTICLE_SECTIONS)) c[s] = (c[s]||0)+1;
  for (const [k,v] of Object.entries(c).sort((a,b)=>b[1]-a[1])) console.log(k.padEnd(26), v);
  console.log('总计', Object.keys(m.ARTICLE_SECTIONS).length);
});
"
```
Expected: 合计 181；每个分区迁入数 ≥ 4（`infra` 若不足 4，按设计文档 §3.2 并入 `systems-internals/`）

- [ ] **Step 8: 提交**

```bash
git add boring/scripts/lib/section-mapping.mjs boring/scripts/lib/section-mapping.test.mjs
git commit -m "feat(content): 建立博客分区映射表与完整性测试

显式的 181 篇 文件名→分区 映射表，作为迁移脚本的唯一事实来源。
配套测试断言覆盖全部根目录文章、无重复、目标分区存在、篇数不失衡。"
```

---
## Task 2: 迁移脚本

脚本做四件事：校验映射表 → 移动文件 → 注入 `aliases:` → 生成新分区 `_index.md`。全部支持 `--dry-run`。

**Files:**
- Create: `boring/scripts/reorganize-sections.mjs`
- Create: `boring/scripts/reorganize-sections.test.mjs`

- [ ] **Step 1: 写失败的测试**

创建 `boring/scripts/reorganize-sections.test.mjs`：

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const scriptPath = resolve(__dirname, 'reorganize-sections.mjs');

// The script takes the content root as its first argument, so the tests can
// drive it against a throwaway directory instead of the real blog.
function run(args) {
    return spawnSync('node', [scriptPath, ...args], { encoding: 'utf8' });
}

function makeContent(dir) {
    writeFileSync(join(dir, 'a.md'), '---\ntitle: "A"\ndate: 2026-01-01\n---\n\nbody a\n');
    writeFileSync(join(dir, 'b.md'), '---\ntitle: "B"\nslug: "bee"\ndate: 2026-01-02\n---\n\nbody b\n');
    writeFileSync(join(dir, '_index.md'), '---\ntitle: "Root"\n---\n');
}

test('dry-run reports the moves without touching the filesystem', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--dry-run', '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    assert.ok(existsSync(join(tmp, 'a.md')), 'dry-run must not move files');
    assert.match(r.stdout, /dry-run/);
    rmSync(tmp, { recursive: true });
});

test('moves the article into the target section', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    assert.ok(!existsSync(join(tmp, 'a.md')), 'a.md must leave the root');
    assert.ok(existsSync(join(tmp, 'alpha', 'a.md')), 'a.md must land in alpha/');
    rmSync(tmp, { recursive: true });
});

test('injects an alias preserving the old root-level URL', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const moved = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    assert.match(moved, /^aliases:\s*$/m, 'aliases block must be present');
    assert.match(moved, /- "\/blog\/a\/"/, 'alias must be the old root URL');
    rmSync(tmp, { recursive: true });
});

test('derives the alias from the slug field when present', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const moved = readFileSync(join(tmp, 'alpha', 'b.md'), 'utf8');
    assert.match(moved, /- "\/blog\/bee\/"/, 'alias must follow the slug, not the filename');
    rmSync(tmp, { recursive: true });
});

test('refuses to run when the mapping does not cover every article', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha' })]);
    assert.notEqual(r.status, 0, 'must exit non-zero');
    assert.match(r.stderr, /b\.md/, 'must name the uncovered file');
    assert.ok(existsSync(join(tmp, 'a.md')), 'must not move anything when the mapping is incomplete');
    rmSync(tmp, { recursive: true });
});

test('creates the target section with an _index.md when it is missing', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const index = join(tmp, 'alpha', '_index.md');
    assert.ok(existsSync(index), 'the section must get an _index.md');
    const content = readFileSync(index, 'utf8');
    assert.match(content, /^title:/m);
    assert.match(content, /^paginate_by:/m);
    rmSync(tmp, { recursive: true });
});

test('converts TOML frontmatter to YAML and still injects the alias', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    writeFileSync(join(tmp, 't.md'), '+++\ntitle = "T"\ndate = 2026-01-01\n+++\n\nbody t\n');
    writeFileSync(join(tmp, '_index.md'), '---\ntitle: "Root"\n---\n');
    const r = run([tmp, '--map', JSON.stringify({ 't.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const moved = readFileSync(join(tmp, 'alpha', 't.md'), 'utf8');
    assert.ok(moved.startsWith('---'), 'TOML must become YAML');
    assert.match(moved, /- "\/blog\/t\/"/, 'alias must be injected after conversion');
    rmSync(tmp, { recursive: true });
});

test('keeps the rest of the frontmatter byte for byte', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    // Block-style arrays and escaped quotes are both in the real corpus:
    // re-serializing the frontmatter would drop the tags and corrupt the title.
    writeFileSync(join(tmp, 'c.md'),
        '---\ntitle: "Pi \\\"为什么\\\" 值得读"\n' +
        'taxonomies:\n  tags: ["AI", "LLM", "Agent"]\n' +
        'extra:\n  update_date: "2026-08-06"\n' +
        '---\n\nbody c\n');
    writeFileSync(join(tmp, '_index.md'), '---\ntitle: "Root"\n---\n');
    const r = run([tmp, '--map', JSON.stringify({ 'c.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const moved = readFileSync(join(tmp, 'alpha', 'c.md'), 'utf8');
    assert.match(moved, /tags: \["AI", "LLM", "Agent"\]/, 'the tags array must survive intact');
    assert.match(moved, /update_date: "2026-08-06"/, 'nested fields must survive intact');
    assert.match(moved, /title: "Pi .*值得读"/, 'the title must survive intact');
    rmSync(tmp, { recursive: true });
});

test('is idempotent: a second run changes nothing', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const map = JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' });
    run([tmp, '--map', map]);
    const first = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    const r = run([tmp, '--map', map]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const second = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    assert.equal(second, first, 'a second run must not change the file');
    rmSync(tmp, { recursive: true });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd boring && node --test scripts/reorganize-sections.test.mjs`
Expected: FAIL with `Cannot find module '.../reorganize-sections.mjs'`

- [ ] **Step 3: 写脚本**

创建 `boring/scripts/reorganize-sections.mjs`：

```javascript
#!/usr/bin/env node
// One-shot: move the root-level blog articles into their sections.
//
// Every root-level article must appear in the mapping table (ARTICLE_SECTIONS
// in ./lib/section-mapping.mjs) exactly once. The script refuses to run
// otherwise, so a forgotten article cannot silently drop out of the taxonomy.
//
// For each article it also injects an `aliases:` entry holding the old
// root-level URL, so every URL that was live before the move keeps working.
// The pattern follows what the talks/ section already does.
//
// Usage:
//   node scripts/reorganize-sections.mjs [content-root] [--dry-run]
//
// Options:
//   --dry-run          print the planned changes, write nothing
//   --map <json>      override the mapping table (used by the tests)
//   --content <dir>   content root (default: content/blog)
//                     may also be given as the first positional argument

import { readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync, existsSync } from 'node:fs';
import { join, resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './lib/parse-frontmatter.mjs';
import { ARTICLE_SECTIONS, NEW_SECTIONS } from './lib/section-mapping.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
let dryRun = false;
let contentDir = null;
let mappingOverride = null;
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run') dryRun = true;
    else if (args[i] === '--map') mappingOverride = JSON.parse(args[++i]);
    else if (args[i] === '--content') contentDir = args[++i];
    else if (!args[i].startsWith('--')) contentDir = args[i];
}
if (!contentDir) contentDir = 'content/blog';

const root = resolve(contentDir);
const mapping = mappingOverride || ARTICLE_SECTIONS;

// --- Collect the root-level articles -------------------------------------
const rootArticles = [];
for (const name of readdirSync(root)) {
    if (!name.endsWith('.md') || name === '_index.md') continue;
    if (!statSync(join(root, name)).isFile()) continue;
    rootArticles.push(name);
}
rootArticles.sort();

// --- Validate the mapping before touching anything ------------------------
// An article that has already been moved into its section is fine: the
// script is idempotent, so a second run sees an empty root and does
// nothing. Only articles still sitting at the root must be mapped.
const problems = [];
for (const name of rootArticles) {
    if (!mapping[name]) problems.push('not mapped: ' + name);
}
for (const name of Object.keys(mapping)) {
    if (rootArticles.includes(name)) continue;
    // Not at the root -- it must have been moved already, and it must have
    // landed in the section the mapping names.
    const moved = join(root, mapping[name], name);
    if (!existsSync(moved)) {
        problems.push('mapping references a file that is neither at the root nor in ' + mapping[name] + ': ' + name);
    }
}
if (problems.length > 0) {
    console.error('[reorg] the mapping table is incomplete, nothing was moved:');
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
}

// --- Plan ------------------------------------------------------------------
const plans = rootArticles.map((name) => {
    const section = mapping[name];
    const source = join(root, name);
    const target = join(root, section, name);
    const sourceText = readFileSync(source, 'utf8');
    const { data } = parseFrontmatter(sourceText);
    // Zola names the output directory after the `slug` field when it is set,
    // so the old URL follows the slug, not the filename.
    const slug = data.slug ? String(data.slug) : name.replace(/\.md$/, '');
    return {
        name,
        section,
        source,
        target,
        existingAliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
        oldUrl: '/blog/' + slug + '/',
        newUrl: '/blog/' + section + '/' + slug + '/',
    };
});

for (const p of plans) {
    console.log((dryRun ? '[dry-run]' : '[reorg]') + ' ' + p.name + ' -> ' + p.section + '/  ' + p.oldUrl + ' => ' + p.newUrl);
}

// --- Execute ---------------------------------------------------------------
let moved = 0;
let aliasesAdded = 0;
let tomlConverted = 0;
let skipped = 0;

for (const plan of plans) {
    // Idempotency: if the article already sits in its section with the right
    // alias, leave it alone.
    if (existsSync(plan.target) && !existsSync(plan.source)) {
        const current = readFileSync(plan.target, 'utf8');
        if (current.includes('"' + plan.oldUrl + '"')) { skipped++; continue; }
    }

    const sourceText = readFileSync(plan.source, 'utf8');
    const { format, data, body } = parseFrontmatter(sourceText);
    if (format === 'toml') tomlConverted++;

    // Merge the old URL into the aliases, keeping whatever was already there.
    const aliases = [...plan.existingAliases];
    if (!aliases.includes(plan.oldUrl)) aliases.push(plan.oldUrl);
    if (aliases.length > plan.existingAliases.length) aliasesAdded++;

    const rebuilt = format === 'toml'
        ? convertTomlToYaml(sourceText, aliases)
        : injectAliases(sourceText, aliases);

    if (!dryRun) {
        mkdirSync(join(root, plan.section), { recursive: true });
        renameSync(plan.source, plan.target);
        writeFileSync(plan.target, rebuilt, 'utf8');
    }
    moved++;
}

// --- Write the _index.md for any section that still lacks one -----------
// NEW_SECTIONS carries the hand-written title and description for the five
// sections the reorganization adds. A section that already has an _index.md
// keeps it untouched.
const sectionMeta = { ...NEW_SECTIONS };
for (const section of Object.values(mapping)) {
    if (!sectionMeta[section]) {
        sectionMeta[section] = {
            title: section,
            description: section + ' 分区文章集合，收录该主题下的全部文章，按时间倒序排列。',
            paginate_by: 20,
        };
    }
}
for (const [name, meta] of Object.entries(sectionMeta)) {
    const dir = join(root, name);
    const indexPath = join(dir, '_index.md');
    if (existsSync(indexPath)) { skipped++; continue; }
    if (!existsSync(dir)) continue;   // the section received no articles
    const content = '---\n'
        + 'title: "' + meta.title + '"\n'
        + 'description: "' + meta.description + '"\n'
        + 'paginate_by: ' + meta.paginate_by + '\n'
        + 'sort_by: "date"\n'
        + '---\n';
    if (!dryRun) writeFileSync(indexPath, content, 'utf8');
    console.log((dryRun ? '[dry-run]' : '[reorg]') + ' created ' + relative(root, indexPath));
}

console.log('[reorg] ' + (dryRun ? 'dry-run' : 'done') + ': moved=' + moved + ' aliases=' + aliasesAdded + ' toml=' + tomlConverted + ' skipped=' + skipped);
process.exit(0);

// --- helpers ---------------------------------------------------------------

// Inject the aliases block into the existing YAML frontmatter.
//
// The frontmatter is NOT re-serialized from the parsed object. Doing that
// would lose data: the repository's parser in lib/parse-frontmatter.mjs
// cannot read a block-style array (tags: with - item lines parses back as an
// empty object), and it does not unescape the backslash-quotes that appear in
// two of the Pi series titles. Re-serializing would drop every tag from 168
// of the 181 articles and corrupt two titles.
//
// Textual injection leaves every existing byte of the frontmatter alone and
// only appends the aliases block, so the round trip is lossless by
// construction.
function injectAliases(source, aliases) {
    if (aliases.length === 0) return source;
    const lines = source.split(/\r?\n/);
    const endIdx = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (endIdx === -1) {
        console.error('[reorg] could not find the end of the frontmatter block');
        process.exit(1);
    }
    const block = ['aliases:'].concat(aliases.map((a) => '  - "' + a + '"'));
    lines.splice(endIdx, 0, ...block);
    return lines.join('\n');
}

// Convert TOML frontmatter to YAML, then inject the aliases.
//
// Only the three TOML articles are affected, so the conversion is done by
// hand rather than through a full re-serializer: the values are simple
// scalars and one array each.
function convertTomlToYaml(source, aliases) {
    const { data, body } = parseFrontmatter(source);
    const lines = [];
    for (const [key, value] of Object.entries(data)) {
        if (key === 'aliases') continue;
        if (Array.isArray(value)) {
            lines.push(key + ': [' + value.map(yamlScalar).join(', ') + ']');
        } else if (value && typeof value === 'object') {
            lines.push(key + ':');
            for (const [k, v] of Object.entries(value)) {
                // A nested array must stay an array. Passing it through
                // yamlScalar would turn it into a single comma-joined
                // string, and zola rejects a string where a taxonomy
                // expects a list.
                if (Array.isArray(v)) {
                    lines.push('  ' + k + ': [' + v.map(yamlScalar).join(', ') + ']');
                } else {
                    lines.push('  ' + k + ': ' + yamlScalar(v));
                }
            }
        } else {
            lines.push(key + ': ' + yamlScalar(value));
        }
    }
    let yaml = lines.join('\n') + '\n';
    if (aliases.length > 0) {
        yaml += 'aliases:\n' + aliases.map((a) => '  - "' + a + '"').join('\n') + '\n';
    }
    return '---\n' + yaml + '---\n' + body;
}

function yamlScalar(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'number') return String(v);
    const s = String(v);
    // Quote anything YAML would misread: the indicator characters, the
    // brackets, and anything with leading or trailing whitespace.
    if (/[:#&*!|>'"%@\x60{}\[\],\n]/.test(s) || s !== s.trim() || s === '') {
        return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    }
    return s;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd boring && node --test scripts/reorganize-sections.test.mjs`
Expected: PASS — 8 tests pass, 0 fail

- [ ] **Step 5: 提交**

```bash
git add boring/scripts/reorganize-sections.mjs boring/scripts/reorganize-sections.test.mjs
git commit -m "feat(content): 博客分区迁移脚本

按映射表移动根目录文章到分区，注入 aliases 保留旧 URL，
TOML frontmatter 转 YAML，为新分区生成 _index.md，支持 --dry-run。"
```

---

## Task 3: 试运行迁移（dry-run）并核对

正式迁移前必须先看一遍 dry-run 输出。181 篇的变更一次做错就要全部回滚。

**Files:**
- No file changes (read-only verification)

- [ ] **Step 1: 跑 dry-run**

Run: `cd boring && node scripts/reorganize-sections.mjs --dry-run`
Expected: 输出 181 行 `[dry-run] <file> -> <section>/` 迁移计划 + 5 行 `[dry-run] created ..._index.md`，末行 `[reorg] dry-run: moved=181 ...`

- [ ] **Step 2: 核对没有意外目标**

Run:
```bash
cd boring && node scripts/reorganize-sections.mjs --dry-run | grep '^\[dry-run\]' | grep -v created | awk '{print $3}' | sed 's|/$||' | sort | uniq -c | sort -rn
```
Expected: 11 个分区，篇数合计 181，无 0 篇分区

- [ ] **Step 3: 抽查 10 篇文章的归置是否合理**

从输出里随机挑 10 行，逐条对照文章标题判断归置是否合理。**重点检查**：
- `paper-reading` 不出现在输出里（约束 1）
- `talks` 不出现在输出里（那 48 篇已带 alias，本就不该动）
- `pi-agent-series-*` 4 篇 → `ai-tooling/`（不是 `ai-agent/`）
- 3 篇 TOML 文章归位正确

- [ ] **Step 4: 确认文章数没变**

Run: `cd boring && ls content/blog/*.md | grep -v '_index.md' | wc -l`
Expected: 181 —— 若不是 181，说明有文章已被移走，先 `git checkout -- .` 恢复再继续

---

## Task 4: 正式执行迁移

**Files:**
- Modify: 181 个 `boring/content/blog/*.md`（移动到分区目录 + 注入 aliases）
- Create: `boring/content/blog/{system-design,ai-tooling,software-craft,systems-internals,essays}/_index.md`

- [ ] **Step 1: 确认工作区干净**

Run: `git status --short`
Expected: 无输出。若有输出，先 `git stash` 或处理掉

- [ ] **Step 2: 执行迁移**

Run: `cd boring && node scripts/reorganize-sections.mjs`
Expected: `[reorg] done: moved=181 aliases=181 toml=3 skipped=0`（skipped 应为 0，因为新分区尚不存在）

- [ ] **Step 3: 验证根目录已清空**

Run: `cd boring && ls content/blog/*.md`
Expected: 只有 `_index.md`

- [ ] **Step 4: 验证文章总数不变**

Run: `cd boring && find content/blog -name '*.md' ! -name '_index.md' | wc -l`
Expected: 518（迁移前 518 = 337 + 181）

- [ ] **Step 5: 验证 alias 已注入**

Run: `cd boring && grep -rl 'aliases:' content/blog --include='*.md' | wc -l`
Expected: ≥ 181（`talks/` 原有 48 篇也带 aliases，故总数为 229）

**注意**：`scripts/lib/parse-frontmatter.mjs` 只能读**行内**数组（`tags: [a, b]`），读不了块状列表（`- item` 换行）。迁移脚本注入的 `aliases:` 是块状列表，所以 `parseFrontmatter` 读回来是 `{}`——**这是预期的**，Zola 用真正的 YAML 解析器，能正确读块状列表。判断 alias 是否正确，以 `zola build` 的产物为准（Task 9 Step 3），不要用仓库自己的解析器去断言。

- [ ] **Step 6: 抽查 3 篇的 frontmatter 完整性**

Run:
```bash
cd boring && for f in content/blog/system-design/consistent-hashing-measured.md \
                content/blog/essays/attention-and-metacognition.md \
                content/blog/software-craft/java-double-list-outlier-removal.md; do
  echo "=== $f"; head -12 "$f"
done
```
Expected: 每篇都是 `---` 开头、YAML frontmatter、含 `title`、`date`、`description`、`taxonomies.tags`、`aliases`；第 2、3 篇（原 TOML）已转为 YAML

- [ ] **Step 7: 验证新分区索引已生成**

Run: `cd boring && for d in system-design ai-tooling software-craft systems-internals essays; do echo "=== $d"; cat content/blog/$d/_index.md; done`
Expected: 5 个文件，每个含 `title` / `description` / `paginate_by: 20` / `sort_by: "date"`，且**不含** `taxonomies`

- [ ] **Step 8: 跑 frontmatter 审计**

Run: `cd boring && yarn audit`
Expected: `missing=0`，退出码 0

- [ ] **Step 9: 提交**

```bash
git add -A boring/content/blog
git commit -m "refactor(content): 181 篇文章收进分区目录

按映射表把根目录文章移入 23+5 个分区，并为每篇注入 aliases
保留迁移前的根级 URL。3 篇 TOML frontmatter 同步转为 YAML。"
```

---
## Task 5: 更新导航配置

**Files:**
- Modify: `boring/config.toml`（`nav_sections` 块，当前在第 59~101 行）

- [ ] **Step 1: 替换 nav_sections**

把 `config.toml` 中现有的 `nav_sections = [ ... ]` 整个数组替换为：

```toml
nav_sections = [
  { name = "分类", url = "/blog/sections/" },
  { name = "公开演讲", url = "/blog/talks/" },
  {
    name = "后端与基础设施",
    children = [
      { name = "Spring 源码",      url = "/blog/spring/" },
      { name = "Redis",            url = "/blog/redis/" },
      { name = "Kafka",            url = "/blog/kafka/" },
      { name = "Flink",            url = "/blog/flink/" },
      { name = "ZooKeeper",        url = "/blog/zookeeper/" },
      { name = "HBase",            url = "/blog/hbase/" },
      { name = "HDFS",             url = "/blog/hdfs/" },
      { name = "C/C++",            url = "/blog/cpp/" },
      { name = "基础设施",         url = "/blog/infra/" },
      { name = "Linux 与系统性能", url = "/blog/systems-internals/" },
    ],
  },
  {
    name = "AI 工程",
    children = [
      { name = "AI 推理工程",    url = "/blog/inference-engineering/" },
      { name = "AI Agent 工程", url = "/blog/ai-agent/" },
      { name = "Prompt",        url = "/blog/prompt/" },
      { name = "论文阅读",      url = "/blog/paper-reading/" },
      { name = "AI 工具链",     url = "/blog/ai-tooling/" },
    ],
  },
  {
    name = "软件工程",
    children = [
      { name = "系统设计与架构", url = "/blog/system-design/" },
      { name = "软件工程方法论", url = "/blog/software-craft/" },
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
      { name = "SRE",                    url = "/blog/sre/" },
      { name = "Weekly",                 url = "/blog/weekly/" },
      { name = "Tutorial",               url = "/blog/tutorial/" },
      { name = "Linux 是 Agent 的底层", url = "/blog/linux-is-the-agent/" },
      { name = "SICP Python 版",        url = "/blog/sicp-with-python/" },
      { name = "随笔与思考",             url = "/blog/essays/" },
    ],
  },
]
```

- [ ] **Step 2: 验证条数**

Run: `cd boring && grep -c 'url = "/blog/' config.toml`
Expected: **28**（迁移前 21 = 20 个已注册分区 + `sections/` 自身；新增 5 个新分区 + 补注册 `linux-is-the-agent` 与 `sicp-with-python` 两个漏掉的 = 28）

注意：迁移后共有 **28 个内容分区** + `sections/` 索引页 = 29 个分区目录（另加 `prompt/demo/` 嵌套子分区）。导航覆盖除 `sections/` 自身外的全部 28 个内容分区。

- [ ] **Step 3: 验证每个 url 都有对应目录**

Run:
```bash
cd boring && grep -o 'url = "/blog/[^"]*"' config.toml | sed 's|url = "/blog/||;s|/"||' | sort -u | while read s; do
  [ -d "content/blog/$s" ] || echo "MISSING DIR: $s"
done
```
Expected: 无输出

- [ ] **Step 4: 提交**

```bash
git add boring/config.toml
git commit -m "feat(nav): 重排导航分组并补注册漏掉的分区

新增「软件工程」分组，纳入 system-design 与 software-craft；
补注册 linux-is-the-agent 与 sicp-with-python 两个此前
有完整索引页却未出现在导航里的分区。"
```

---

## Task 6: 更新 seed-section-meta 的 titleMap

**Files:**
- Modify: `boring/scripts/seed-section-meta.mjs`（`titleMap` 常量，当前在第 14~32 行）

- [ ] **Step 1: 补 5 个新分区**

在 `titleMap` 对象里，`speech: '巴菲特演讲集锦',` 之后追加：

```javascript
  'system-design': '系统设计与架构',
  'ai-tooling': 'AI 工具链',
  'software-craft': '软件工程方法论',
  'systems-internals': 'Linux 与系统性能',
  essays: '随笔与思考',
```

- [ ] **Step 2: 验证脚本仍可运行**

Run: `cd boring && node scripts/seed-section-meta.mjs content/blog --dry-run`
Expected: 退出码 0，输出 `[seed] dry-run: created=0 patched=0 skipped=N`（已有 `_index.md` 且有 description 的分区被 skip）

- [ ] **Step 3: 提交**

```bash
git add boring/scripts/seed-section-meta.mjs
git commit -m "chore(scripts): seed-section-meta 的 titleMap 补 5 个新分区"
```

---

## Task 7: 更新 site-output 测试的导航断言

导航从 4 组 19 项变成 5 组 21 项，断言必须同步。

**Files:**
- Modify: `boring/tests/site-output.test.mjs`（第 254~266 行的 `top-level nav groups collapse the previous flat list into 5 group triggers` 测试）

- [ ] **Step 1: 更新断言**

把该测试改名以反映新结构，并更新三处数字：

```javascript
test('top-level nav groups collapse the previous flat list into 5 group triggers', async () => {
    const { document } = (await loadOutput('index.html')).window;
    const flatItems = [...document.querySelectorAll('[data-site-navigation] [data-site-nav] a.site-nav__item')];
    const groupTriggers = [...document.querySelectorAll('[data-site-navigation] [data-site-nav] button.site-nav__item')];
    const dropdownPanels = [...document.querySelectorAll('[data-site-navigation] [data-site-nav] .site-dropdown__panel')];
    const dropdownItems = [...document.querySelectorAll('[data-site-navigation] [data-site-nav] a.site-dropdown__item')];

    assert.equal(flatItems.length, 2, '分类 与 三笔账 是仅有的两个平级单向链接');
    assert.deepEqual(flatItems.map((el) => el.getAttribute('href')), ['/blog/sections/', '/blog/talks/']);
    assert.equal(groupTriggers.length, 5, 'five group triggers must be present (后端/AI/软件工程/翻译/其他)');
    assert.equal(dropdownPanels.length, 5, 'each group must render a dropdown panel');
    assert.equal(dropdownItems.length, 21, 'all 21 grouped sections must be reachable as dropdown children');
    assert.equal(
        groupTriggers.every((el) => el.getAttribute('aria-expanded') === 'false'),
        true,
        'all group triggers must start collapsed'
    );
    assert.equal(
        groupTriggers.every((el) => el.getAttribute('aria-haspopup') === 'true'),
        true,
        'all group triggers must declare aria-haspopup'
    );
});
```

- [ ] **Step 2: 重建站点产物**

Run: `cd boring && yarn build && zola build -o roc-blog --force`
Expected: 两条命令均退出码 0

- [ ] **Step 3: 跑集成测试**

Run: `cd boring && yarn test:site`
Expected: 全绿。若 `dropdownItems.length` 报的不是 21，先核对 `config.toml` 的实际子项数，再修正断言与配置二者之一

- [ ] **Step 4: 提交**

```bash
git add boring/tests/site-output.test.mjs
git commit -m "test(site): 导航断言同步到 5 组 21 项"
```

---

## Task 8: 新增分类完整性测试

把「每篇文章都有分类目录」这条不变式变成可执行的断言，防止将来新增文章时忘记归类。

**Files:**
- Create: `boring/tests/section-coverage.test.mjs`
- Modify: `boring/package.json`（`test:site` 脚本）

- [ ] **Step 1: 写测试**

创建 `boring/tests/section-coverage.test.mjs`：

```javascript
// Guards the reorganization invariant: every article lives in a section, every
// section is reachable from the navigation, and every moved article kept its
// old URL alive through an alias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const boringRoot = resolve(__dirname, '..');
const blogRoot = join(boringRoot, 'content/blog');
const outputRoot = join(boringRoot, 'roc-blog');

function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (entry.name.endsWith('.md')) out.push(full);
    }
    return out;
}

function sectionOf(file) {
    return file.slice(blogRoot.length + 1).split('/')[0];
}

function articles() {
    return walk(blogRoot).filter((f) => !f.endsWith('_index.md'));
}

test('no article is left at the root of content/blog', () => {
    const rootFiles = readdirSync(blogRoot).filter((n) => n.endsWith('.md') && n !== '_index.md');
    assert.deepEqual(rootFiles, [], 'every article must live inside a section directory');
});

test('every section that holds articles has an _index.md', () => {
    const sections = new Set(articles().map(sectionOf));
    for (const section of sections) {
        assert.ok(
            existsSync(join(blogRoot, section, '_index.md')),
            'section ' + section + ' holds articles but has no _index.md'
        );
    }
});

test('every section appears in the navigation', () => {
    const config = readFileSync(join(boringRoot, 'config.toml'), 'utf8');
    const sections = new Set(articles().map(sectionOf));
    const missing = [...sections].filter((s) => !config.includes('/blog/' + s + '/'));
    assert.deepEqual(missing, [], 'these sections hold articles but are not in nav_sections');
});

test('the section index page lists every new section', () => {
    const html = readFileSync(join(outputRoot, 'blog/sections/index.html'), 'utf8');
    for (const section of ['system-design', 'ai-tooling', 'software-craft', 'systems-internals', 'essays']) {
        assert.ok(html.includes('/blog/' + section + '/'), 'the section index must link to ' + section);
    }
});

test('every article in a migrated section carries an alias for its old URL', () => {
    // The five new sections and the six reused ones hold the articles that
    // moved out of the root, so every one of them needs the alias that keeps
    // the pre-migration /blog/<slug>/ URL alive.
    const migrated = new Set([
        'system-design', 'ai-tooling', 'software-craft', 'systems-internals', 'essays',
        'ai-agent', 'inference-engineering', 'prompt', 'infra', 'cpp',
    ]);
    const missing = [];
    for (const file of articles()) {
        const section = sectionOf(file);
        if (!migrated.has(section)) continue;
        const source = readFileSync(file, 'utf8');
        if (!/^aliases:\s*$/m.test(source)) missing.push(section + '/' + file.split('/').pop());
    }
    assert.deepEqual(missing, [], 'migrated articles must keep an alias for the old URL');
});
```

- [ ] **Step 2: 把新测试加进 test:site**

把 `boring/package.json` 的 `test:site` 脚本改成：

```json
"test:site": "node --test tests/site-output.test.mjs tests/section-coverage.test.mjs"
```

- [ ] **Step 3: 运行测试**

Run: `cd boring && yarn test:site`
Expected: 全绿，5 个新测试通过

- [ ] **Step 4: 提交**

```bash
git add boring/tests/section-coverage.test.mjs boring/package.json
git commit -m "test(site): 新增分类覆盖度测试

锁定「每篇文章都在分区里、每个分区都在导航里、迁入文章都还有 alias」
这三条不变式，防止将来新增文章时忘记归类。"
```

---

## Task 9: 全流程验证

**Files:**
- No file changes (verification only)

- [ ] **Step 1: 跑单元测试**

Run: `cd boring && yarn test`
Expected: 全绿（含新增的 `section-mapping.test.mjs` 与 `reorganize-sections.test.mjs`）

- [ ] **Step 2: 跑完整 CI 模拟**

Run: `bash scripts/ci-local.sh`（仓库根目录）
Expected: 9 步全部 `[PASS]`，汇总 `Failed: 0`，退出码 0

- [ ] **Step 3: 抽查旧 URL 仍可访问**

zola build 会为每个 `aliases:` 生成一个跳转页。挑 3 篇迁入前在根目录的文章，确认构建产物里旧路径存在且内容是跳转：

Run:
```bash
cd boring && for s in consistent-hashing-measured agent-token-cost-per-task harness-engineering; do
  f="roc-blog/blog/$s/index.html"
  if [ -f "$f" ] && grep -q 'Redirect' "$f"; then
    echo "OK alias redirect: $s -> $(grep -o 'target = "[^"]*"' "$f" | head -1)"
  else
    echo "MISSING: $s"
  fi
done
```
Expected: 三行都是 `OK alias redirect`，且目标指向新分区路径（如 `/blog/system-design/consistent-hashing-measured/`）

- [ ] **Step 4: 抽查新 URL 正常**

Run:
```bash
cd boring && for p in "system-design/consistent-hashing-measured" \
                "ai-tooling/harness-engineering" \
                "essays/the-human-is-the-loop"; do
  if [ -f "roc-blog/blog/$p/index.html" ]; then echo "OK new page: $p"; else echo "MISSING: $p"; fi
done
```
Expected: 三行都是 `OK new page`

- [ ] **Step 5: 确认首页链接无 404**

Run: `cd boring && yarn test:site`
Expected: 全绿。`tests/site-output.test.mjs` 的第一个测试会遍历首页 `main a[href]` 并断言每个链接在构建产物中存在

- [ ] **Step 6: 提交生成产物（若有变化）**

```bash
git status --short
```
Expected: 若 `boring/roc-blog/` 被 gitignore 则无输出；若 `static/home-index.json` 或 `static/related-index.json` 有变化则提交它们：

```bash
git add boring/static/home-index.json boring/static/related-index.json
git commit -m "chore(site): 重建文章索引"
```

---

## Task 10: 更新项目文档

仓库的 `AGENTS.md` 与 `CLAUDE.md` 记录了内容结构，重组后需要同步，否则下一位维护者会按旧的 23 分区模型操作。

**Files:**
- Modify: `AGENTS.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1: 更新 AGENTS.md**

找到提到「Content lives at `boring/content/blog/*.md`（YAML frontmatter, dated articles, sectioned into Zola subsections）」的那一段，改为：

```markdown
Content lives at `boring/content/blog/<section>/`. Every article sits in a section
directory with its own `_index.md`; there are no articles at the root of
`content/blog/`. 23 pre-existing sections plus 5 added by the 2026-12-12
reorganization (system-design, ai-tooling, software-craft, systems-internals,
essays) cover all 518 articles. New sections need both a directory with
`_index.md` and a `nav_sections` entry in `config.toml`.
```

同时在 `## Pitfalls` 里补一条：

```markdown
- **`paper-reading/` has a hardcoded slug list** — `templates/paper-reading.html` renders
  three groups from literal slug arrays, so an article moved into `paper-reading/`
  does not appear on its landing page unless the template arrays AND the counts in
  `tests/site-output.test.mjs` are updated together.
```

- [ ] **Step 2: 更新 CLAUDE.md**

找到「Articles live as flat `.md` files in `boring/content/blog/`, with some organized into Zola subsections」那句，改为：

```markdown
Articles live in `boring/content/blog/<section>/`, each section carrying its own
`_index.md`. The root of `content/blog/` holds only `_index.md` — every article
belongs to a section. Sections carry either curated series (with a dedicated
template such as `paper-reading.html` / `inference-engineering.html`) or
loose essays (the five sections added in the 2026-12-12 reorganization).
```

- [ ] **Step 3: 提交**

```bash
git add AGENTS.md CLAUDE.md
git commit -m "docs: 同步分类体系重组后的内容结构说明

记录「文章全部位于分区目录内、根目录不再有文章」这一新结构，
并标注 paper-reading 模板硬编码 slug 这个坑。"
```

---

## 基线说明：worktree 需要链接 node_modules

worktree 是独立检出，**不带 `node_modules/`**。直接跑 `yarn test` 会有 5 个 `static/js/*.test.mjs` 失败（找不到 `jsdom`），`yarn build` 的 postcss 步骤也会失败。

**实施第一步**：

```bash
cd boring
ln -s /Users/shichaopeng/Work/self-dir/roc-blog/boring/node_modules node_modules
```

链接之后 `yarn test` 与 `yarn build` 都正常，不需要 `yarn install`（本机没有可用的 npm registry）。

另外 `npx` 会写 `~/.npm/_cacache`，该目录在本机是 root 所有、会报 EPERM。必要时加 `NPM_CONFIG_CACHE=/tmp/npm-cache`。

---

## 本机环境的两个已知障碍

`scripts/ci-local.sh` 在本机跑下来是 **9 步里 8 步通过、1 步失败**，失败的是 `yarn install`：

```
[FAIL] yarn install
info There appears to be trouble with your network connection. Retrying...
```

原因是内网 npm registry (`npm.corp.kuaishou.com`) 在本机不可达。**这与本次改造无关**——`node_modules` 已经从主仓库软链过来，`yarn build`、`yarn test`、`yarn test:site` 全都跑得通。

另外 `yarn.lock` 被 `.gitignore` 忽略，所以 `yarn install` 每次都要重新解析依赖，网络不通就必然失败。本机验证时用软链的 `node_modules` 即可：

```bash
cd boring
ln -s /Users/shichaopeng/Work/self-dir/roc-blog/boring/node_modules node_modules
echo "boring/node_modules" >> .git/info/exclude   # 软链不是目录，.gitignore 的 node_modules/ 匹配不到
```

其余 8 步（fonts / build / test / audit / OG / zola build / test:site）全部通过。

---

## 完成标准

全部任务完成后，以下必须同时成立：

| # | 不变式 | 验证方式 |
|---|---|---|
| 1 | `content/blog/` 根目录只有 `_index.md` | `ls boring/content/blog/*.md` |
| 2 | 每篇文章都在某个分区目录内 | `yarn test:site` 的 `no article is left at the root` |
| 3 | 每个有文章的分区都有 `_index.md` | `yarn test:site` 的 `every section that holds articles has an _index.md` |
| 4 | 每个分区都在 `nav_sections` 中登记 | `yarn test:site` 的 `every section appears in the navigation` |
| 5 | 文章总数仍为 518 | `find boring/content/blog -name '*.md' ! -name '_index.md' | wc -l` |
| 6 | 旧 URL 仍可访问 | `yarn test:site` + Task 9 Step 3 |
| 7 | `paper-reading/` 仍为 30 篇且模板未动 | `yarn test:site` 的 paper-reading 断言 |
| 8 | `yarn audit` 无 error | `cd boring && yarn audit` |
| 9 | `yarn test` 全绿 | `cd boring && yarn test` |
| 10 | `yarn test:site` 全绿 | `cd boring && yarn test:site` |
| 11 | `scripts/ci-local.sh` 退出码 0 | `bash scripts/ci-local.sh` |

---

## 计划自检

**Spec 覆盖检查**

| Spec 章节 | 对应任务 |
|---|---|
| §2 In scope：181 篇移入分区 | Task 1（映射表）+ Task 4（执行） |
| §2 In scope：新建 5 个分区及 `_index.md` | Task 1（NEW_SECTIONS）+ Task 4 Step 7 |
| §2 In scope：注入 `aliases:` | Task 2（脚本）+ Task 4 |
| §2 In scope：`nav_sections` 重排 | Task 5 |
| §2 In scope：迁移脚本 + `--dry-run` | Task 2 + Task 3 |
| §2 In scope：验证 | Task 9 |
| §3.1/§3.2：目标分类体系 | Task 1 Step 5（映射表 + NEW_SECTIONS） |
| §3.3：三条归置边界规则 | Task 1 Step 5（映射表注释 + 边界判定清单） |
| §3.4：导航结构 | Task 5 |
| §4：URL 兼容策略 | Task 2（alias 注入逻辑）+ Task 9 Step 3 |
| §4.5：slug 字段的交互 | Task 2（`oldUrl` 从 `data.slug` 推导）+ Task 2 测试 |
| §5.1：脚本职责 | Task 2 |
| §6：执行顺序 | Task 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 |
| §7.1：构建脚本无需修改 | Task 9 Step 2（`yarn build` 重建索引） |
| §7.3：新分区 `_index.md` 约定 | Task 1（NEW_SECTIONS）+ Task 2（生成逻辑） |
| §7.5：`seed-section-meta` titleMap | Task 6 |
| §8.1：脚本自身保护 | Task 2 测试（覆盖不全即退出、幂等、TOML 转换） |
| §8.2：验证清单 | Task 9 + 各任务内的验证步骤 |
| §8.3：回滚方案 | Task 4 Step 1 + git 本身 |
| §9：风险与缓解 | Task 3（dry-run 核对）、Task 4 Step 4/5（数量校验）、Task 9 Step 3/4（URL 抽查） |
| §10：交付物清单 | Task 1、2、4、5、6、7、8、10 |
| §11：不变式 | Task 8（变成可执行断言）+ 完成标准表 |

**占位符扫描**：全文无 TBD / TODO / 「类似 Task N」/ 无代码的步骤。所有代码块给出完整可粘贴内容。

**类型一致性核对**：`ARTICLE_SECTIONS`（对象，键为文件名，值为分区名）、`NEW_SECTIONS`（对象，键为分区名，值为 `{title, description, paginate_by}`）、`EXISTING_TARGETS`（数组）、`ALL_TARGETS`（数组）在 Task 1 定义，Task 2 从 `./lib/section-mapping.mjs` 导入同名导出，Task 1 的测试也导入同名 —— 一致。

**与 spec 的偏差（已在设计中确认）**
1. `paper-reading/` 不迁入文章（约束 1）—— spec §3.1 原写「~3 篇」，改为 0 篇
2. 复用分区迁入数由「48 篇」调整为「~46 篇」，差额补入 `essays/`
3. 新建分区迁入数由「~133」调整为「~135」，合计仍为 181
4. spec §3.4 的导航例子未含新增分组名，Task 5 给出了完整版本

---

## 计划编写期的实测发现（已修正进上面的步骤）

这份计划的代码不是写完就算的——它被提取出来实际跑过。四个真实缺陷在实测中暴露并已修正，**实施时不必再踩**：

### 发现 1：frontmatter 重新序列化会丢掉全部标签（最严重）

最初的实现把 frontmatter 解析成对象再重新渲染成 YAML。实测 181 篇文章，**168 篇的 `taxonomies.tags` 丢失**。

原因：仓库自己的 `scripts/lib/parse-frontmatter.mjs` 只认**行内数组**（`tags: [a, b]`），认不了**块状列表**（`- item` 换行）。重新序列化输出的是块状列表，再解析回来就成了空对象。

**修正**：改为**文本注入**——在原 frontmatter 末尾原样追加 `aliases:` 块，其余每一个字节都不动。往返因此在构造上就是无损的。

### 发现 2：重新序列化会破坏带转义引号的标题

两篇 Pi 系列文章的标题含 `\\"约束\\"` 这样的转义引号。解析器不还原转义，重新序列化时又转义一次，标题变成 `\\\\"约束\\\\"`，双倍转义。

**修正**：同上，文本注入不做重新序列化。

### 发现 3：TOML 转 YAML 时嵌套数组被压成字符串

3 篇 TOML 文章里，`[taxonomies] tags = [...]` 转换后变成 `tags: "成长方法,注意力,元认知"`——一个字符串。**zola build 直接报错**（taxonomy 要 list 不要 string），2 篇文章构建失败。

原因：嵌套对象的分支直接对值调用 `yamlScalar`，数组被当成字符串处理。

**修正**：嵌套分支里补上数组判断，数组保持数组。

### 发现 4：脚本不认位置参数，第二次运行会报错

初版脚本只认 `--content`，但测试把内容根目录作为第一个位置参数传入。第二个问题是重跑时，已迁移的文章不在根目录了，映射表校验会判定「映射表不完整」而退出。

**修正**：脚本接受位置参数；校验逻辑改为——根目录的文章必须被映射，已不在根目录的文章必须确实落在映射指定的分区里（这样重跑是幂等的）。

### 实测结果

用修正后的脚本对全部 181 篇真实文章跑了一次完整迁移（复制到临时目录，不动仓库）：

- `zola build` → **518 pages, 31 sections, 0 orphan**，无报错
- 每篇文章的 body、`title`、`date`、`description`、`taxonomies.tags`、`extra` 全部逐字段比对**无差异**
- 181 个 alias 全部指向正确的旧 URL，zola 为每个生成了跳转页
- 3 篇 TOML 文章转成 YAML 后字段完整
- 根目录只剩 `_index.md`

**注意 `aliases:` 的格式**：脚本注入的是块状列表，`parseFrontmatter` 读回来是 `{}`，**这是预期的**。zola 用真正的 YAML 解析器，能正确读块状列表——上面 `zola build` 成功并生成了跳转页就是证据。验证 alias 一律以 zola 构建产物为准，不要用仓库自己的解析器去断言。
