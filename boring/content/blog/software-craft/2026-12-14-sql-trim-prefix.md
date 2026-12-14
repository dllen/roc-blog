---
title: "删除编号前的 AB，为什么把正文里的 A 也吃了？"
date: 2026-12-14
draft: true
description: "仓库把旧标签 AB 加在商品编号前。原编号为 A17，导出后变成 ABA17，清理时调用了 ltrim。第二个参数提供一组可以反复剥离的字符。A、B、A 都符合，碰到数字一才停。检查最左两个字符后按固定长度切一次，可以留下原编号的 A。"
tldr: "第二个参数提供一组可以反复剥离的字符。A、B、A 都符合，碰到数字一才停。检查最左两个字符后按固定长度切一次，可以留下原编号的 A。"
taxonomies:
  tags: ["SQLite", "SQL", "文本处理"]
keywords: ["清理字符", "SQLite", "文本处理"]
---

仓库把旧标签 AB 加在商品编号前。原编号为 A17，导出后变成 ABA17，清理时调用了 ltrim。

以下示例使用 SQLite 3.55.0。

```sql
WITH label(s) AS (VALUES('ABA17'))
SELECT ltrim(s,'AB') AS stripped,
 CASE WHEN substr(s,1,2)='AB' THEN substr(s,3) ELSE s END AS once FROM label;
```

```text
stripped | once
"17" | "A17"
```

第二个参数提供一组可以反复剥离的字符。A、B、A 都符合，碰到数字一才停。检查最左两个字符后按固定长度切一次，可以留下原编号的 A。

若碰到 BA17，指定的前缀根本没出现，字符集合清理仍会剥到只剩 17。开头顺序本身就是信息。

前缀根本不存在时也要保留整串。有些编号自己就以 AB 起头，若缺少来源版本，仅凭文本仍没法知道它是否加过前缀。

---

参考资料 · SQLite 官方文档 [Built-In Scalar SQL Functions](https://sqlite.org/lang_corefunc.html#ltrim)
