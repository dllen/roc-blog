---
title: "没传昵称和主动清空昵称，取出来怎么都是空？"
date: 2026-12-14
draft: true
description: "个人资料允许局部更新。第一份请求没带昵称，第二份把昵称明确设为 null。前者应该沿用旧名，后者要清掉它。取值函数给出两个 SQL 空值。再查路径的 JSON 类型，第一份没有类型，第二份返回字符串 null。结果里给字符串加了引号，两者就能直接区分。"
tldr: "取值函数给出两个 SQL 空值。再查路径的 JSON 类型，第一份没有类型，第二份返回字符串 null。结果里给字符串加了引号，两者就能直接区分。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["缺键与空", "SQLite", "JSON"]
---

个人资料允许局部更新。第一份请求没带昵称，第二份把昵称明确设为 null。前者应该沿用旧名，后者要清掉它。

取值函数给出两个 SQL 空值。再查路径的 JSON 类型，第一份没有类型，第二份返回字符串 null。结果里给字符串加了引号，两者就能直接区分。

以下示例使用 SQLite 3.55.0。

```sql
WITH req(i,s) AS (VALUES(1,'{}'),(2,'{"nick":null}'))
SELECT i,json_extract(s,'$.nick') AS value,json_type(s,'$.nick') AS kind FROM req ORDER BY i;
```

```text
i | value | kind
1 | NULL | NULL
2 | NULL | "null"
```

换成空字符串，第二行的类型会变成 text。它与未传、显式清空一起构成了三个值得保留的输入状态。

更新前要让请求保留字段是否出现的信息。若中间程序已经把两种情况都变成同一个空值，数据库无法再推断用户意图。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jtype)
