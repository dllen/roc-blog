---
title: "附件个数为零，能证明收到的是空数组吗？"
date: 2026-12-14
draft: true
description: "上传接口规定附件列表可以为空，但不能传成单个数字。测试分别送入空数组、数字和缺少字段的对象。求数组长度，前两行都得到零。第三行因为路径不存在得到空值。补上类型后，才能把符合要求的空数组和格式错误的标量分开。"
tldr: "求数组长度，前两行都得到零。第三行因为路径不存在得到空值。补上类型后，才能把符合要求的空数组和格式错误的标量分开。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["数组大小", "SQLite", "JSON"]
---

上传接口规定附件列表可以为空，但不能传成单个数字。测试分别送入空数组、数字和缺少字段的对象。

求数组长度，前两行都得到零。第三行因为路径不存在得到空值。补上类型后，才能把符合要求的空数组和格式错误的标量分开。

以下示例使用 SQLite 3.55.0。

```sql
WITH docs(i,s) AS (VALUES(1,'{"f":[]}'),(2,'{"f":7}'),(3,'{}'))
SELECT i,json_array_length(s,'$.f') AS n,json_type(s,'$.f') AS kind FROM docs ORDER BY i;
```

```text
i | n | kind
1 | 0 | "array"
2 | 0 | "integer"
3 | NULL | NULL
```

把数字七装进只有一项的数组，长度才从零变成一，类型也会跟着改变。

对于必填字段，校验可以分别返回缺失、类型错误和数量超限。若只看长度上限，传错一个数字也可能过关。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jarraylen)
