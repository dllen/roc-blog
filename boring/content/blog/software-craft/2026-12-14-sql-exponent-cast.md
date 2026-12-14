---
title: "表格导出的 3e2，转成整数怎么只剩三？"
date: 2026-12-14
draft: true
description: "一列件数在表格里显示成科学计数法，导出的文件保存文本 3e2。仓库导入时直接把这串字符转换成整数。直接读整数只取到整数前缀三。按数值解释可以识别指数，得到三百。两种路径最后都可能存成整数，光查落库类型找不到问题。"
tldr: "直接读整数只取到整数前缀三。按数值解释可以识别指数，得到三百。两种路径最后都可能存成整数，光查落库类型找不到问题。"
taxonomies:
  tags: ["SQLite", "SQL", "数值与类型"]
keywords: ["文本指数", "SQLite", "数值与类型"]
---

一列件数在表格里显示成科学计数法，导出的文件保存文本 3e2。仓库导入时直接把这串字符转换成整数。

以下示例使用 SQLite 3.55.0。

```sql
WITH feed(v) AS (VALUES('3e2'))
SELECT cast(v AS INTEGER) AS direct,cast(v AS NUMERIC) AS parsed,
 typeof(cast(v AS NUMERIC)) AS kind FROM feed;
```

```text
direct | parsed | kind
3 | 300 | "integer"
```

直接读整数只取到整数前缀三。按数值解释可以识别指数，得到三百。两种路径最后都可能存成整数，光查落库类型找不到问题。

换成带单位的 3kg，两条路径都得到三。两种转换结果相同，仍不能推出输入是一个纯数字。

先定义导入列能否使用指数、小数和前导符号。转换有结果不等于整串都合法，后缀带单位时尤其要查原文。

---

参考资料 · SQLite 官方文档 [SQL Language Expressions](https://sqlite.org/lang_expr.html#castexpr)
