---
title: "替换目录前缀，链接后半段怎么也改了？"
date: 2026-12-14
draft: true
description: "归档系统给资源换前缀，原路径开头和文件名里都恰好含有 old。只希望改掉开头的那一级目录。replace 会把每一个相同片段换掉。先核对开头的四个字符是否为 old 加斜线，匹配时从第五个字符起原样拼回，文件名就能保留。"
tldr: "replace 会把每一个相同片段换掉。先核对开头的四个字符是否为 old 加斜线，匹配时从第五个字符起原样拼回，文件名就能保留。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["字面替换", "SQLite", "文本处理"]
---

归档系统给资源换前缀，原路径开头和文件名里都恰好含有 old。只希望改掉开头的那一级目录。

以下示例使用 SQLite 3.55.0。

```sql
WITH path(s) AS (VALUES('old/art/old.png'))
SELECT replace(s,'old','new') AS everywhere,
 CASE WHEN substr(s,1,4)='old/' THEN 'new/'||substr(s,5) ELSE s END AS prefix FROM path;
```

```text
everywhere | prefix
"new/art/new.png" | "new/art/old.png"
```

replace 会把每一个相同片段换掉。先核对开头的四个字符是否为 old 加斜线，匹配时从第五个字符起原样拼回，文件名就能保留。

把目录换成 older，全局替换连目录本身也改成 newer。边界判断会原样留下这条路径。

如果路径开头只是 older，不能按前三个字母判断。把目录分隔符也纳入条件，就能区分完整目录名和更长的单词。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#replace)
