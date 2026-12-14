---
title: "整数一、小数一和文本一，去重后剩几个？"
date: 2026-12-14
draft: true
description: "三条导入记录在电子表格里都显示为一。保留原始值的临时查询分别接收整数、浮点数和一段文本。按原值去重，两个数值相等，文本单独留下。统一转换成数值后只剩一种。转成文本又会把小数的一点零保留下来。"
tldr: "按原值去重，两个数值相等，文本单独留下。统一转换成数值后只剩一种。转成文本又会把小数的一点零保留下来。"
taxonomies:
  tags: ["SQLite", "SQL", "数值与类型"]
keywords: ["数字等价", "SQLite", "数值与类型"]
---

三条导入记录在电子表格里都显示为一。保留原始值的临时查询分别接收整数、浮点数和一段文本。

按原值去重，两个数值相等，文本单独留下。统一转换成数值后只剩一种。转成文本又会把小数的一点零保留下来。

以下示例使用 SQLite 3.55.0。

```sql
WITH raw(v) AS (VALUES(1),(1.0),('1'))
SELECT count(DISTINCT v) AS original,count(DISTINCT cast(v AS NUMERIC)) AS numeric_keys,
 count(DISTINCT cast(v AS TEXT)) AS text_keys FROM raw;
```

```text
original | numeric_keys | text_keys
2 | 1 | 2
```

将文本一改成零一，转成文本后一共出现三种写法。数值去重仍只看到一个一。

若这一列是工牌编号，前导零可能有意义。若它是计量值，数值归一更合适。已经声明列类型的表可能在写入时做过转换，先查实际存储类型。

---

参考资料 · SQLite 官方文档 [Datatypes In SQLite](https://sqlite.org/datatype3.html#sortorder)
