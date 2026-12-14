---
title: "一月二日的时间戳，自动识别后怎么变成了公元前？"
date: 2026-12-14
draft: true
description: "老数据里有一个数 86400，本意是从一九七〇年元旦起过了整整一天。导入脚本为了兼容多种格式，使用自动识别。这个小整数同时落在可解释为儒略日的范围内。自动模式给出遥远的古代日期，声明 unixepoch 才得到预想中的一月二日。"
tldr: "这个小整数同时落在可解释为儒略日的范围内。自动模式给出遥远的古代日期，声明 unixepoch 才得到预想中的一月二日。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["时间编码", "SQLite", "时间边界"]
---

老数据里有一个数 86400，本意是从一九七〇年元旦起过了整整一天。导入脚本为了兼容多种格式，使用自动识别。

以下示例使用 SQLite 3.55.0。

```sql
WITH stamp(n) AS (VALUES(86400))
SELECT datetime(n,'auto') AS guessed,datetime(n,'unixepoch') AS explicit_time FROM stamp;
```

```text
guessed | explicit_time
"-4476-06-15 12:00:00" | "1970-01-02 00:00:00"
```

这个小整数同时落在可解释为儒略日的范围内。自动模式给出遥远的古代日期，声明 unixepoch 才得到预想中的一月二日。

把输入改成 1700000000，两列都落到二〇二三年。这只能说明大数没有碰上同一段歧义范围。

只拿近年的大整数验证导入工具，看不到这种歧义。来源混杂时应带上时间编码和单位，特别留意早期记录与测试用的零值。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#automod)
