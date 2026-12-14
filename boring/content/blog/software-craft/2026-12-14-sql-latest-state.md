---
title: "查每件货的最新状态，为什么已经签收的货还在路上？"
date: 2026-12-14
draft: true
description: "同一包裹先发出，随后签收。仓库想找当前还在途的包裹，于是在排时间顺序之前，只留下了运输中的记录。过滤掉签收以后，排在第一的自然还是发出记录。右侧从完整历史取最新一条，再检查它是否在途。两个数字分别回答曾经在途和现在在途。"
tldr: "过滤掉签收以后，排在第一的自然还是发出记录。右侧从完整历史取最新一条，再检查它是否在途。两个数字分别回答曾经在途和现在在途。"
taxonomies:
  tags: ["SQLite", "SQL", "排序与取样"]
keywords: ["状态排序", "SQLite", "排序与取样"]
---

同一包裹先发出，随后签收。仓库想找当前还在途的包裹，于是在排时间顺序之前，只留下了运输中的记录。

以下示例使用 SQLite 3.55.0。

```sql
WITH parcel(seq,state) AS (VALUES(1,'sent'),(2,'arrived'))
SELECT (SELECT count(*) FROM (SELECT 1 FROM parcel WHERE state='sent' ORDER BY seq DESC LIMIT 1)) AS ever_sent,
 (SELECT state='sent' FROM parcel ORDER BY seq DESC LIMIT 1) AS still_sent;
```

```text
ever_sent | still_sent
1 | 0
```

过滤掉签收以后，排在第一的自然还是发出记录。右侧从完整历史取最新一条，再检查它是否在途。两个数字分别回答曾经在途和现在在途。

把签收事件序号改成零，最新记录才真的变成在途。这时两种问法答得一样，历史里依然保留两种状态。

状态流水可能补录，最好用能代表业务先后的事件序号。到库时间只适合回答系统何时知道某件事。

---

参考资料 · SQLite 官方文档 [SELECT](https://sqlite.org/lang_select.html#orderby)
