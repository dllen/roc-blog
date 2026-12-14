---
title: "订单金额写成字符串，为什么两元也能通过十元门槛？"
date: 2026-12-14
draft: true
description: "两个订单都标价二元。一个对象写数字二，另一个写字符串二。筛选条件直接拿提取结果与整数十比较。取出的文本没有列定义替它转成数字。在这里，文本按存储类别排在数字后面，比较大于十就得到真。显式转换后，两笔都回到门槛以下。"
tldr: "取出的文本没有列定义替它转成数字。在这里，文本按存储类别排在数字后面，比较大于十就得到真。显式转换后，两笔都回到门槛以下。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["数值提取", "SQLite", "JSON"]
---

两个订单都标价二元。一个对象写数字二，另一个写字符串二。筛选条件直接拿提取结果与整数十比较。

取出的文本没有列定义替它转成数字。在这里，文本按存储类别排在数字后面，比较大于十就得到真。显式转换后，两笔都回到门槛以下。

以下示例使用 SQLite 3.55.0。

```sql
WITH orders(i,s) AS (VALUES(1,'{"v":2}'),(2,'{"v":"2"}')),
 extracted AS (SELECT i,json_extract(s,'$.v') AS v FROM orders)
SELECT i,typeof(v) AS kind,v>10 AS raw,cast(v AS NUMERIC)>10 AS parsed FROM extracted ORDER BY i;
```

```text
i | kind | raw | parsed
1 | "integer" | 0 | 0
2 | "text" | 1 | 0
```

把字符串改成 20，两种比较都通过。若接口测试只准备高于门槛的金额，就发现不了类型差异。

转换能说明差异来自哪里，却不能代替金额格式校验。要求数值类型时，可以将字符串单独列出，交给补录流程判断。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jex)
