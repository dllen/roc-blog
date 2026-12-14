---
title: "英文标签能合并，为什么带重音的大小写还分两组？"
date: 2026-12-14
draft: true
description: "把 A 和 a 当成同一个标签以后，又导入了大写 É 和小写 é。搜索框约定忽略大小写，标签统计却还有三组。本次环境使用 SQLite 内置的 NOCASE 规则。英文这一对可以合并，带重音的这一对仍分开。看内置 lower 对大写 É 的输出，也能发现折叠范围有限。"
tldr: "本次环境使用 SQLite 内置的 NOCASE 规则。英文这一对可以合并，带重音的这一对仍分开。看内置 lower 对大写 É 的输出，也能发现折叠范围有限。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["大小写", "SQLite", "文本处理"]
---

把 A 和 a 当成同一个标签以后，又导入了大写 É 和小写 é。搜索框约定忽略大小写，标签统计却还有三组。

以下示例使用 SQLite 3.55.0。

```sql
WITH tag(s) AS (VALUES('A'),('a'),('É'),('é'))
SELECT count(DISTINCT s) AS raw,count(DISTINCT s COLLATE NOCASE) AS folded,
 lower('É') AS lowered FROM tag;
```

```text
raw | folded | lowered
4 | 3 | "É"
```

本次环境使用 SQLite 内置的 NOCASE 规则。英文这一对可以合并，带重音的这一对仍分开。看内置 lower 对大写 É 的输出，也能发现折叠范围有限。

若把重音字母换成 B 和 b，分组数就降为二。只用英文大小写验收，会高估默认规则能处理的文字范围。

若应用另装了排序规则，得用部署环境做同一组对照。搜索、唯一性检查与分组应共享一套明确的大小写约定。

---

参考资料 · SQLite 官方文档 [Datatypes In SQLite](https://sqlite.org/datatype3.html#collation)
