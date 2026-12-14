---
title: "开关只接受布尔值，数字一怎么混进来了？"
date: 2026-12-14
draft: true
description: "配置里两条记录的开关分别写成 true 和数字一。只看提取出的数值，两条都能通过等于一的判断。SQLite 把单独提取的真值表现为整数一。json_type 仍能分清 true 和 integer，哪种写法该被接受，取决于配置格式的约定。"
tldr: "SQLite 把单独提取的真值表现为整数一。json_type 仍能分清 true 和 integer，哪种写法该被接受，取决于配置格式的约定。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["布尔类型", "SQLite", "JSON"]
---

配置里两条记录的开关分别写成 true 和数字一。只看提取出的数值，两条都能通过等于一的判断。

以下示例使用 SQLite 3.55.0。

```sql
WITH conf(i,s) AS (VALUES(1,'{"on":true}'),(2,'{"on":1}'))
SELECT i,json_extract(s,'$.on') AS v,json_type(s,'$.on') AS kind FROM conf ORDER BY i;
```

```text
i | v | kind
1 | 1 | "true"
2 | 1 | "integer"
```

SQLite 把单独提取的真值表现为整数一。json_type 仍能分清 true 和 integer，哪种写法该被接受，取决于配置格式的约定。

第一份配置换成 false，提取值变为零，但类型仍清楚地说明它是布尔假。

只允许布尔型时要同时考虑 true 和 false。把值为零的记录直接过滤掉，会把合法的关闭操作也丢掉。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jtype)
