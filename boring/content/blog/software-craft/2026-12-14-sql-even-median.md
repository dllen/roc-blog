---
title: "四个报价，拿中间那个究竟拿哪一个？"
date: 2026-12-14
draft: true
description: "报价依次为十、十一、五十和八十。采购要拿中位数作谈判参考，同时想知道能否找到一家恰好按中位数供货。给排好序的报价从一编号。总数为四时，两个位置公式分别选中二和三，均值为三十点五。总数为奇数时两个位置重合，只选中一行。"
tldr: "给排好序的报价从一编号。总数为四时，两个位置公式分别选中二和三，均值为三十点五。总数为奇数时两个位置重合，只选中一行。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["中间值", "SQLite", "排序与取样"]
---

报价依次为十、十一、五十和八十。采购要拿中位数作谈判参考，同时想知道能否找到一家恰好按中位数供货。

给排好序的报价从一编号。总数为四时，两个位置公式分别选中二和三，均值为三十点五。总数为奇数时两个位置重合，只选中一行。

以下示例使用 SQLite 3.55.0。

```sql
WITH bid(v) AS (VALUES(10),(11),(50),(80)),
 pos AS (SELECT v,row_number() OVER(ORDER BY v) AS i,count(*) OVER() AS n FROM bid)
SELECT min(v) AS low,avg(v) AS middle,max(v) AS high FROM pos
WHERE i BETWEEN (n+1)/2 AND (n+2)/2;
```

```text
low | middle | high
11 | 30.5 | 50
```

拿掉八十元的报价，只剩三家。两个中间位置都指向十一元，单凭这组结果无法判断偶数时会如何取舍。

若必须给出真实候选，把较低中位或较高中位写进规则。相同价格的供应商仍要保留各自的一票。

---

参考资料 · SQLite 官方文档 [Window Functions](https://sqlite.org/windowfunctions.html#builtins)
