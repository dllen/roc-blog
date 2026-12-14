---
title: "开店三天只成交两天，日均流水怎么算？"
date: 2026-12-14
draft: true
description: "周末市集开了三天。第一天收六十元，第三天收九十元，第二天开门却没卖出东西。收银流水自然缺了中间那一天。数流水中的不同日期，只会得到两天。营业表有完整的三天，把它放在左侧保留每一天，无流水的日期也留在分母里，平均值才对应营业日。"
tldr: "数流水中的不同日期，只会得到两天。营业表有完整的三天，把它放在左侧保留每一天，无流水的日期也留在分母里，平均值才对应营业日。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["开店天数", "SQLite", "报表分母"]
---

周末市集开了三天。第一天收六十元，第三天收九十元，第二天开门却没卖出东西。收银流水自然缺了中间那一天。

以下示例使用 SQLite 3.55.0。

```sql
WITH opened(d) AS (VALUES(1),(2),(3)),
 sale(d,n) AS (VALUES(1,60),(3,90))
SELECT 1.0*sum(n)/count(DISTINCT sale.d) AS selling,
 1.0*sum(n)/count(DISTINCT opened.d) AS open_days
FROM opened LEFT JOIN sale ON opened.d=sale.d;
```

```text
selling | open_days
75.0 | 50.0
```

数流水中的不同日期，只会得到两天。营业表有完整的三天，把它放在左侧保留每一天，无流水的日期也留在分母里，平均值才对应营业日。

把第一天的六十元分成两笔三十元，两列结果都不动。用流水行数作分母的版本却会从七十五变成五十。

每一天有多笔收款时，连接后的行数又会增加。这里按不同营业日期作分母，并假定营业表每天只有一行，否则金额会被重复匹配。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#fromclause)
