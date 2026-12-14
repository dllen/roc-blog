---
title: "问卷里填了零分，算不算回答过？"
date: 2026-12-14
draft: true
description: "三张回收表中，一位给零分，一位没填，一位给八分。负责回访的人希望找到漏答者，评分看板却只展示一个平均值。星号数回收表，列名数实际填过的分数。零分占一个位置，空白不占。强行把空白填成零，相当于替第三位受访者作出了一个负面评价。"
tldr: "星号数回收表，列名数实际填过的分数。零分占一个位置，空白不占。强行把空白填成零，相当于替第三位受访者作出了一个负面评价。"
taxonomies:
  tags: ["SQLite", "SQL", "报表分母"]
keywords: ["已答卷", "SQLite", "报表分母"]
---

三张回收表中，一位给零分，一位没填，一位给八分。负责回访的人希望找到漏答者，评分看板却只展示一个平均值。

以下示例使用 SQLite 3.55.0。

```sql
WITH survey(score) AS (VALUES(0),(NULL),(8))
SELECT count(*) AS returned,count(score) AS answered,
       avg(score) AS mean,avg(coalesce(score,0)) AS filled FROM survey;
```

```text
returned | answered | mean | filled
3 | 2 | 4.0 | 2.6666666666666665
```

星号数回收表，列名数实际填过的分数。零分占一个位置，空白不占。强行把空白填成零，相当于替第三位受访者作出了一个负面评价。

把漏答者改成明确打零，已答人数从二变成三。补零均值一动不动，这正是它掩盖了新反馈的地方。

把回收量和作答量并排放，才能从八分、零分和空白还原均值。若表单把空白存成空字符串，应在计数前单独识别它。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#count)
