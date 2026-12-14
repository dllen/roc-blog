---
title: "退款后又满一百，奖励到底触发几次？"
date: 2026-12-14
draft: true
description: "账户先消费一百二十，随后退五十，又消费四十。活动既可能奖励首次满百，也可能每次从门槛下方跨过时都发。三笔后的累计额依次是一百二十、七十、一百一十。找最早达标序号得到一。用上一次累计额低于一百作为附加条件，则有两次跨越。"
tldr: "三笔后的累计额依次是一百二十、七十、一百一十。找最早达标序号得到一。用上一次累计额低于一百作为附加条件，则有两次跨越。"
taxonomies:
  tags: ["SQLite", "SQL", "窗口计算"]
keywords: ["累计突破", "SQLite", "窗口计算"]
---

账户先消费一百二十，随后退五十，又消费四十。活动既可能奖励首次满百，也可能每次从门槛下方跨过时都发。

以下示例使用 SQLite 3.55.0。

```sql
WITH pay(i,n) AS (VALUES(1,120),(2,-50),(3,40)),
 totals AS (SELECT i,n,sum(n) OVER(ORDER BY i) AS amt FROM pay)
SELECT min(i) FILTER(WHERE amt>=100) AS first_hit,
 count(*) FILTER(WHERE amt>=100 AND amt-n<100) AS crossings FROM totals;
```

```text
first_hit | crossings
1 | 2
```

三笔后的累计额依次是一百二十、七十、一百一十。找最早达标序号得到一。用上一次累计额低于一百作为附加条件，则有两次跨越。

若退款只有十元，账户从未跌破门槛。两笔后续交易都在门槛以上，却没有第二次跨越。

若活动开始时已有余额，第一笔的前值不能随手填零。还得说明退款会不会撤销已经发出的奖励。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#aggwinfunc)
