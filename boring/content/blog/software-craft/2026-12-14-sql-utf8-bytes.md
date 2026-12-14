---
title: "限制八个字节，三个字的昵称怎么也超长？"
date: 2026-12-14
draft: true
description: "旧接口只留八字节给昵称。输入小山茶三个汉字，页面按文字长度通过，落库前却被长度检查拦下。这次数据库使用 UTF-8。三个汉字各占三字节，合计九字节。转成二进制后按长度计算，可以和右边十六进制结果逐对核对。"
tldr: "这次数据库使用 UTF-8。三个汉字各占三字节，合计九字节。转成二进制后按长度计算，可以和右边十六进制结果逐对核对。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["字节预算", "SQLite", "文本处理"]
---

旧接口只留八字节给昵称。输入小山茶三个汉字，页面按文字长度通过，落库前却被长度检查拦下。

以下示例使用 SQLite 3.55.0。

```sql
WITH nick(s) AS (VALUES('小山茶'))
SELECT length(s) AS points,length(cast(s AS BLOB)) AS bytes,hex(s) AS encoded FROM nick;
```

```text
points | bytes | encoded
3 | 9 | "E5B08FE5B1B1E88CB6"
```

这次数据库使用 UTF-8。三个汉字各占三字节，合计九字节。转成二进制后按长度计算，可以和右边十六进制结果逐对核对。

把最后一个汉字换成字母 A，码点数仍是三，字节数却从九变成七。这个昵称就能装进原来的八字节。

若传输前还要转义，真正需要检查的是编码完成的负载。截取前八字节可能正好切进最后一个字的中间。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#length)
