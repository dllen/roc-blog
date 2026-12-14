---
title: "跨渠道拉新，给名单补了来源列为什么人数涨了？"
date: 2026-12-14
draft: true
description: "同一个编号七，既报了线上活动又到了线下。两个渠道编号共用一套身份体系。原表只保留编号，新表要求保留渠道供追踪。只合并编号时重复会消失。把渠道也放到 UNION 两边，两个结果行已经不同。此时一行描述一次渠道覆盖，总人数要重新按编号去重。"
tldr: "只合并编号时重复会消失。把渠道也放到 UNION 两边，两个结果行已经不同。此时一行描述一次渠道覆盖，总人数要重新按编号去重。"
taxonomies:
  tags: ["SQLite", "SQL", "集合与缺失"]
keywords: ["带来源合并", "SQLite", "集合与缺失"]
---

同一个编号七，既报了线上活动又到了线下。两个渠道编号共用一套身份体系。原表只保留编号，新表要求保留渠道供追踪。

只合并编号时重复会消失。把渠道也放到 UNION 两边，两个结果行已经不同。此时一行描述一次渠道覆盖，总人数要重新按编号去重。

以下示例使用 SQLite 3.55.0。

```sql
WITH reach(id,src) AS (SELECT 7,'web' UNION SELECT 7,'hall')
SELECT count(*) AS channels_reached,count(DISTINCT id) AS people FROM reach;
```

```text
channels_reached | people
2 | 1
```

两次都来自线上时，合并结果又只剩一行。它能表示渠道覆盖，却连活动参加次数也还原不了。

想保留每人的全部来源，可以把渠道明细单独保存。若只允许一条首触渠道，还需时间与同刻的裁决规则。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#compound)
