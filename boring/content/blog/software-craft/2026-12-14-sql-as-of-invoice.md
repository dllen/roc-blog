---
title: "补开几天前的发票，应该查哪一天的价格？"
date: 2026-12-14
draft: true
description: "商品在第 1 天定价九元，第 5 天降到七元，第 9 天回到十元。订单在第 6 天成交，今天才需要补打凭证。所有历史价格里有两行在成交前已生效。取已生效价格里的最大值会挑到九元。按生效日倒排取第一行，才能找回七元。"
tldr: "所有历史价格里有两行在成交前已生效。取已生效价格里的最大值会挑到九元。按生效日倒排取第一行，才能找回七元。"
taxonomies:
  tags: ["SQLite", "SQL", "关联粒度"]
keywords: ["最近价格", "SQLite", "关联粒度"]
---

商品在第 1 天定价九元，第 5 天降到七元，第 9 天回到十元。订单在第 6 天成交，今天才需要补打凭证。

以下示例使用 SQLite 3.55.0。

```sql
WITH price(d,yuan) AS (VALUES(1,9),(5,7),(9,10))
SELECT max(yuan) AS peak,
 (SELECT yuan FROM price WHERE d<=6 ORDER BY d DESC LIMIT 1) AS at_sale
FROM price WHERE d<=6;
```

```text
peak | at_sale
9 | 7
```

所有历史价格里有两行在成交前已生效。取已生效价格里的最大值会挑到九元。按生效日倒排取第一行，才能找回七元。

如果头两次定价都推迟到成交以后，两个结果都会空。这时拿未来的第一份报价补上，只会把缺证据包装成有价格。

同一天能多次改价时，日历日期太粗。需要有明确先后的版本，或者直接在成交时保存实际单价。最早调价以前的订单也要单独查。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#orderby)
