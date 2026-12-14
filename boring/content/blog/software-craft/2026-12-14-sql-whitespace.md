---
title: "看着是空白的一行，为什么 TRIM 后还有长度？"
date: 2026-12-14
draft: true
description: "订单备注只有一个制表符、一个普通空格和一个换行。浏览器把它们折叠起来，审核页看上去像没填。默认 trim 只从两端清掉普通空格。最外面的制表符与换行挡在前面，中间的空格也还在。显式列出这三种字符才会全部清空。"
tldr: "默认 trim 只从两端清掉普通空格。最外面的制表符与换行挡在前面，中间的空格也还在。显式列出这三种字符才会全部清空。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["空白判定", "SQLite", "文本处理"]
---

订单备注只有一个制表符、一个普通空格和一个换行。浏览器把它们折叠起来，审核页看上去像没填。

以下示例使用 SQLite 3.55.0。

```sql
WITH memo(s) AS (VALUES(char(9,32,10)))
SELECT hex(s) AS bytes,length(trim(s)) AS ordinary,
 length(trim(s,char(9,10,32))) AS explicit_set FROM memo;
```

```text
bytes | ordinary | explicit_set
"09200A" | 3 | 0
```

默认 trim 只从两端清掉普通空格。最外面的制表符与换行挡在前面，中间的空格也还在。显式列出这三种字符才会全部清空。

换成三个普通空格，两个清理结果的长度都变成零。肉眼看上去一样的输入，足以让测试给出相反的答案。

先用十六进制看原文，比反复加清洗函数更容易定位。若备注允许多行内容，只判断是否全空即可，别顺手删除用户正文里的换行。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#trim)
