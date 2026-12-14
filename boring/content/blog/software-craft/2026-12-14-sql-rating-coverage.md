---
title: "一个差评也没有，好评率就该写百分之百吗？"
date: 2026-12-14
draft: true
description: "五笔订单只有两笔得到好评，其余买家没有回应。客服想描述已评价者的态度，商家想知道有多少成交拿到了明确好评。写成一表示好评，零表示差评，空值代表沉默。平均值自动只在已表态的两个人里计算。把好评数除以订单数，衡量的是好评覆盖率。"
tldr: "写成一表示好评，零表示差评，空值代表沉默。平均值自动只在已表态的两个人里计算。把好评数除以订单数，衡量的是好评覆盖率。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["好评率", "SQLite", "报表分母"]
---

五笔订单只有两笔得到好评，其余买家没有回应。客服想描述已评价者的态度，商家想知道有多少成交拿到了明确好评。

以下示例使用 SQLite 3.55.0。

```sql
WITH sale(vote) AS (VALUES(1),(1),(NULL),(NULL),(NULL))
SELECT avg(vote) AS among_ratings,
 1.0*sum(vote)/count(*) AS confirmed_share FROM sale;
```

```text
among_ratings | confirmed_share
1.0 | 0.4
```

写成一表示好评，零表示差评，空值代表沉默。平均值自动只在已表态的两个人里计算。把好评数除以订单数，衡量的是好评覆盖率。

若第二名买家改给差评，已评价者的好评率是五成，明确好评只覆盖两成订单。两种数字都能复算，却不能交换标签。

若还要估计所有人的真实态度，可以把三位沉默者分别放到两个极端。现有记录同时容得下四成和十成的好评比例。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#avg)
