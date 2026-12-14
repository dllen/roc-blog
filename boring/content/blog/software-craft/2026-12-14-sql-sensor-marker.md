---
title: "温度读数里有一个破折号，平均值为什么降了？"
date: 2026-12-14
draft: true
description: "采集表有两次有效读数二十和二十二，中间写着一个代表故障的短横线。图表直接对整列求平均。这个标记有内容，平均时占了一份分母，却贡献零。把约定的故障标记转成空值，两条有效读数就能还原二十一度。"
tldr: "这个标记有内容，平均时占了一份分母，却贡献零。把约定的故障标记转成空值，两条有效读数就能还原二十一度。"
taxonomies:
  tags: ["SQLite", "SQL", "数值与类型"]
keywords: ["无效测量", "SQLite", "数值与类型"]
---

采集表有两次有效读数二十和二十二，中间写着一个代表故障的短横线。图表直接对整列求平均。

以下示例使用 SQLite 3.55.0。

```sql
WITH sensor(v) AS (VALUES(20),('-'),(22))
SELECT avg(v) AS raw,avg(nullif(v,'-')) AS clean,
 count(nullif(v,'-')) AS usable FROM sensor;
```

```text
raw | clean | usable
14.0 | 21.0 | 2
```

这个标记有内容，平均时占了一份分母，却贡献零。把约定的故障标记转成空值，两条有效读数就能还原二十一度。

换一种故障标记 offline，原先的清洗逻辑就会失效。有效数回到三，均值又退到十四。

只保留整数和浮点类型也有代价。某个设备可能上报文本形式的合法温度。先按设备协议把状态与读数分列，观察被排除的行数。

---

参考资料 · SQLite 官方文档 [Built-in Aggregate Functions](https://sqlite.org/lang_aggfunc.html#avg)
