---
title: "最小空号一定紧跟在某个旧号后面吗？"
date: 2026-12-14
draft: true
description: "寄存柜从一开始编号，今天只有二、三、五号在用。查询把每个占用编号加一，检查候选是否空闲。这个办法能发现四号和六号，唯独找不到一号。一号前面并没有一张零号使用记录。补上固定起点以后，任何更大的首个空号都必然有一个被占用的前驱。"
tldr: "这个办法能发现四号和六号，唯独找不到一号。一号前面并没有一张零号使用记录。补上固定起点以后，任何更大的首个空号都必然有一个被占用的前驱。"
taxonomies:
  tags: ["SQLite", "SQL", "递归与序列"]
keywords: ["首个空号", "SQLite", "递归与序列"]
---

寄存柜从一开始编号，今天只有二、三、五号在用。查询把每个占用编号加一，检查候选是否空闲。

以下示例使用 SQLite 3.55.0。

```sql
WITH used(n) AS (VALUES(2),(3),(5)),
 candidate(n) AS (VALUES(1) UNION SELECT n+1 FROM used)
SELECT min(n) AS available,min(n) FILTER(WHERE n>1) AS after_used
FROM candidate c WHERE NOT EXISTS(SELECT 1 FROM used u WHERE u.n=c.n);
```

```text
available | after_used
1 | 4
```

这个办法能发现四号和六号，唯独找不到一号。一号前面并没有一张零号使用记录。补上固定起点以后，任何更大的首个空号都必然有一个被占用的前驱。

一号也被占用时，两种办法都找到四号。测试最小空号时，记得留一组首个柜子恰好空着的数据。

若柜子最多只有五个，还要过滤超出容量的候选。查询结果只能说明读到的那一刻可用，分配时仍需防止两个人同时拿走。

---

参考资料 · SQLite 官方文档 [The WITH Clause](https://sqlite.org/lang_with.html#ordinarycte)
