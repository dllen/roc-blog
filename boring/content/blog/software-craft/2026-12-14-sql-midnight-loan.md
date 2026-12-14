---
title: "借书跨过午夜一分钟，该算一天还是零天？"
date: 2026-12-14
draft: true
description: "读者在二十三点五十九分借书，次日零点归还。活动按借阅经过的自然日边界发积分，计时服务却只累计完整的二十四小时。日期部分相减，日历已经翻过一页。时间戳相减只过六十秒，折成完整天数为零。若把起止两日都算作到访日，还有第三种答案。"
tldr: "日期部分相减，日历已经翻过一页。时间戳相减只过六十秒，折成完整天数为零。若把起止两日都算作到访日，还有第三种答案。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["跨午夜", "SQLite", "时间边界"]
---

读者在二十三点五十九分借书，次日零点归还。活动按借阅经过的自然日边界发积分，计时服务却只累计完整的二十四小时。

日期部分相减，日历已经翻过一页。时间戳相减只过六十秒，折成完整天数为零。若把起止两日都算作到访日，还有第三种答案。

以下示例使用 SQLite 3.55.0。

```sql
WITH loan(a,b) AS (VALUES('2026-02-01 23:59','2026-02-02 00:00'))
SELECT julianday(date(b))-julianday(date(a)) AS midnights,
 (unixepoch(b)-unixepoch(a))/86400 AS whole_days FROM loan;
```

```text
midnights | whole_days
1.0 | 0
```

若改到次日二十三点五十九分归还，刚好满二十四小时，两列都是一。跨午夜次数没变，计时结果却多了一天。

这些数字对应不同的产品承诺。把同一段借阅平移到中午，持续时间不变，变化的便是依赖日历边界的那一项。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#uepch)
