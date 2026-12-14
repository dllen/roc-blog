---
title: "没有分隔符的邮箱字段，怎么把整串都当成了域名？"
date: 2026-12-14
draft: true
description: "导入名单里混进了一行没有 @ 符号的文本。提取域名的公式先找 @ 的位置，从下一位开始一直取到结尾。instr 找不到字符就返回零。加一刚好是第一个字符的位置，故障样本于是被完整地复制进域名列。只有找到分隔符时才截取，可以让缺失保持可见。"
tldr: "instr 找不到字符就返回零。加一刚好是第一个字符的位置，故障样本于是被完整地复制进域名列。只有找到分隔符时才截取，可以让缺失保持可见。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["分隔符缺失", "SQLite", "文本处理"]
---

导入名单里混进了一行没有 @ 符号的文本。提取域名的公式先找 @ 的位置，从下一位开始一直取到结尾。

以下示例使用 SQLite 3.55.0。

```sql
WITH raw(s) AS (VALUES('sample'))
SELECT instr(s,'@') AS pos,substr(s,instr(s,'@')+1) AS naive,
 CASE WHEN instr(s,'@')>0 THEN substr(s,instr(s,'@')+1) END AS guarded FROM raw;
```

```text
pos | naive | guarded
0 | "sample" | NULL
```

instr 找不到字符就返回零。加一刚好是第一个字符的位置，故障样本于是被完整地复制进域名列。只有找到分隔符时才截取，可以让缺失保持可见。

在末尾加一个 @，位置就从零变成七。两种写法这次都得到空字符串，说明缺少域名与缺少分隔符需要分别判断。

找到一个 @ 也没有证明格式有效。末尾没有域名或者存在多个分隔符，都需要由输入规则另行处理。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#instr)
