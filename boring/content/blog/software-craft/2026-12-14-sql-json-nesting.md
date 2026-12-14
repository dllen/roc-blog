---
title: "数组套进对象，为什么多了一层引号？"
date: 2026-12-14
draft: true
description: "接口要返回一个有两项的标签数组。中间变量里已经保存了方括号和数字，直接作为字段值传给对象构造函数。普通文本进入构造器会形成字符串。让 json 函数直接解析文本后传入，字段才是可以按下标访问的数组。看外面的花括号很难发现内部类型差异。"
tldr: "普通文本进入构造器会形成字符串。让 json 函数直接解析文本后传入，字段才是可以按下标访问的数组。看外面的花括号很难发现内部类型差异。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["结构嵌套", "SQLite", "JSON"]
---

接口要返回一个有两项的标签数组。中间变量里已经保存了方括号和数字，直接作为字段值传给对象构造函数。

以下示例使用 SQLite 3.55.0。

```sql
WITH src(v) AS (VALUES('[1,2]'))
SELECT json_object('tags',v) AS quoted,json_object('tags',json(v)) AS nested FROM src;
```

```text
quoted | nested
"{\"tags\":\"[1,2]\"}" | "{\"tags\":[1,2]}"
```

普通文本进入构造器会形成字符串。让 json 函数直接解析文本后传入，字段才是可以按下标访问的数组。看外面的花括号很难发现内部类型差异。

将变量改成文本 42，解析后会嵌入一个数字。能解析为 JSON 和能解析为数组是两项检查。

输入若只是用户输入的备注，就应该继续当字符串。只有字段契约要求嵌套结构时才解析，并检查解析结果确实是数组。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#varg)
