---
title: "一月三十一日办月卡，下一次扣费怎么跑到了三月？"
date: 2026-12-14
draft: true
description: "从非闰年的一月三十一日向后推一个月。订阅页面写的是“每月同日”，二月却没有三十一日。SQLite 默认把超出二月底的三天顺延到三月。紧跟在月份偏移后的 floor 会收回到较短月份的末日。两种结果相隔三天。"
tldr: "SQLite 默认把超出二月底的三天顺延到三月。紧跟在月份偏移后的 floor 会收回到较短月份的末日。两种结果相隔三天。"
taxonomies:
  tags: ["SQLite", "SQL", "时间边界"]
keywords: ["月末续约", "SQLite", "时间边界"]
---

从非闰年的一月三十一日向后推一个月。订阅页面写的是“每月同日”，二月却没有三十一日。

SQLite 默认把超出二月底的三天顺延到三月。紧跟在月份偏移后的 floor 会收回到较短月份的末日。两种结果相隔三天。

以下示例使用 SQLite 3.55.0。

```sql
WITH card(d) AS (VALUES('2025-01-31'))
SELECT date(d,'+1 month') AS rollover,
 date(d,'+1 month','floor') AS capped FROM card;
```

```text
rollover | capped
"2025-03-03" | "2025-02-28"
```

换成一月二十八日办卡，两条路径都到二月二十八日。只验每月前二十八天无法检验短月的处理规则。

如果约定每次都在月底结算，应该直接计算目标月末。用下一次扣费日继续向后推，会让一次二月的调整影响三月。

---

参考资料 · SQLite 官方文档 [Date And Time Functions](https://sqlite.org/lang_datefunc.html#dtambg)
