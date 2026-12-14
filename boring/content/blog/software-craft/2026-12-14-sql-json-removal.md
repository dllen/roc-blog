---
title: "删掉第一和第三张图，为什么第四张没了？"
date: 2026-12-14
draft: true
description: "相册按 A、B、C、D 排列，界面勾选了第一张和第三张。传给 JSON 删除函数的原始下标是零和二。按从小到大的次序，先移除 A 后数组缩短，新的二号位置已经是 D。先删二号再删零号，原来的两个位置才都指向预期图片。"
tldr: "按从小到大的次序，先移除 A 后数组缩短，新的二号位置已经是 D。先删二号再删零号，原来的两个位置才都指向预期图片。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["删除索引", "SQLite", "JSON"]
---

相册按 A、B、C、D 排列，界面勾选了第一张和第三张。传给 JSON 删除函数的原始下标是零和二。

以下示例使用 SQLite 3.55.0。

```sql
WITH album(a) AS (VALUES('["A","B","C","D"]'))
SELECT json_remove(a,'$[0]','$[2]') AS ascending,
 json_remove(a,'$[2]','$[0]') AS descending FROM album;
```

```text
ascending | descending
"[\"B\",\"C\"]" | "[\"B\",\"D\"]"
```

按从小到大的次序，先移除 A 后数组缩短，新的二号位置已经是 D。先删二号再删零号，原来的两个位置才都指向预期图片。

若相册原本只有三张，先删 A 后下标二就不再存在。删除操作没有替你报告漏掉的 C，返回值仍是合法数组。

同一数组的原始下标应去重后降序处理。若删除过程中还有别人改动相册，最好用图片身份和相册版本重新确认。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jrm)
