---
title: "文件名末尾取三位，怎么切到了圆点？"
date: 2026-12-14
draft: true
description: "文件名末尾是一个圆点和三个扩展名字母。有人按“总长减三”找到起点，照着其他语言里的下标习惯切了三位。substr 从一开始数。长度减三恰好指向圆点，用负三从右边数就能定位最后三个字符。示例刻意让文件名前部还有一个点，便于检查。"
tldr: "substr 从一开始数。长度减三恰好指向圆点，用负三从右边数就能定位最后三个字符。示例刻意让文件名前部还有一个点，便于检查。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["子串起点", "SQLite", "文本处理"]
---

文件名末尾是一个圆点和三个扩展名字母。有人按“总长减三”找到起点，照着其他语言里的下标习惯切了三位。

以下示例使用 SQLite 3.55.0。

```sql
WITH file(s) AS (VALUES('a.v1.txt'))
SELECT substr(s,length(s)-3,3) AS shifted,substr(s,-3) AS tail FROM file;
```

```text
shifted | tail
".tx" | "txt"
```

substr 从一开始数。长度减三恰好指向圆点，用负三从右边数就能定位最后三个字符。示例刻意让文件名前部还有一个点，便于检查。

把扩展名换成 jpeg，最右三位只剩 peg。修好起始位置后，还要检查“恰好三位”是否一直成立。

若后缀可能是两位、四位或多段，固定取三位就失去依据。测试集里得留一个没有扩展名的文件。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#substr)
