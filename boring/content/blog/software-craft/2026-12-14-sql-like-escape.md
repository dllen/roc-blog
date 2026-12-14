---
title: "搜索货号 A_1，为什么 AB1 也进了结果？"
date: 2026-12-14
draft: true
description: "库里有 A_1 和 AB1 两个货号。输入框允许搜索片段，用户这次明确敲了下划线。LIKE 模式中的下划线可以匹配一个字符。把感叹号声明为转义符，紧接它的下划线才按原字符查找。只想判断字面片段是否出现，也可以查出现位置。"
tldr: "LIKE 模式中的下划线可以匹配一个字符。把感叹号声明为转义符，紧接它的下划线才按原字符查找。只想判断字面片段是否出现，也可以查出现位置。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["文字通配", "SQLite", "文本处理"]
---

库里有 A_1 和 AB1 两个货号。输入框允许搜索片段，用户这次明确敲了下划线。

LIKE 模式中的下划线可以匹配一个字符。把感叹号声明为转义符，紧接它的下划线才按原字符查找。只想判断字面片段是否出现，也可以查出现位置。

以下示例使用 SQLite 3.55.0。

```sql
WITH product(s) AS (VALUES('A_1'),('AB1'))
SELECT s,s LIKE 'A_1' AS pattern,s LIKE 'A!_1' ESCAPE '!' AS literal,
 instr(s,'A_1') AS pos FROM product ORDER BY s;
```

```text
s | pattern | literal | pos
"AB1" | 1 | 0 | 0
"A_1" | 1 | 1 | 1
```

把 AB1 改成 Axx1，它也无法通过原来的模式。一个下划线只占一个字符的位置。

如果输入里还有百分号和感叹号，转义规则必须同时覆盖它们。完整货号精确查找可以直接做等值比较。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#like)
