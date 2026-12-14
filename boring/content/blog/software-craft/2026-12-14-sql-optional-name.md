---
title: "通讯录中间名没填，整行姓名怎么都空了？"
date: 2026-12-14
draft: true
description: "姓名拆成三个字段，中间一段允许空缺。导出时直接把三列用空格串起来，明明有名字和姓氏，结果却没有可显示的文字。拼接运算遇到 NULL，整条表达式会变空。concat_ws 会跳过空值，按剩余字段放分隔符。可选字段若存为空串，两个分隔符就会挤在一起。"
tldr: "拼接运算遇到 NULL，整条表达式会变空。concat_ws 会跳过空值，按剩余字段放分隔符。可选字段若存为空串，两个分隔符就会挤在一起。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["多字段拼接", "SQLite", "文本处理"]
---

姓名拆成三个字段，中间一段允许空缺。导出时直接把三列用空格串起来，明明有名字和姓氏，结果却没有可显示的文字。

拼接运算遇到 NULL，整条表达式会变空。concat_ws 会跳过空值，按剩余字段放分隔符。可选字段若存为空串，两个分隔符就会挤在一起。

以下示例使用 SQLite 3.55.0。

```sql
WITH person(a,b,c) AS (VALUES('Lin',NULL,'Yu'))
SELECT a||' '||b||' '||c AS direct,concat_ws(' ',a,b,c) AS display,
 length(concat_ws(' ',a,b,c)) AS width FROM person;
```

```text
direct | display | width
NULL | "Lin Yu" | 6
```

把 NULL 换成空串，拼出的长度从六变成七。那一个多出来的字符就是中间的第二个空格。

展示之前把只有空格的字段处理为空值，再决定采用哪种姓名顺序。导出用于匹配时要保留原始字段，拼接后很难还原分界。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#concat_ws)
