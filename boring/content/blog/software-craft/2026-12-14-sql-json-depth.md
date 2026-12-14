---
title: "仓库和货架都有编号，递归提取时怎么分清？"
date: 2026-12-14
draft: true
description: "商品文档同时包含仓库编号和货架编号，两个键都叫 id。日志搜索想找所有编号，迁移工具却只应该改仓库的。递归展开后，键名相同的两行各有一条完整路径。只按键筛选适合盘点，写入时还需要知道它属于哪个父对象。"
tldr: "递归展开后，键名相同的两行各有一条完整路径。只按键筛选适合盘点，写入时还需要知道它属于哪个父对象。"
taxonomies:
  tags: ["SQLite", "SQL", "JSON"]
keywords: ["路径重名", "SQLite", "JSON"]
---

商品文档同时包含仓库编号和货架编号，两个键都叫 id。日志搜索想找所有编号，迁移工具却只应该改仓库的。

以下示例使用 SQLite 3.55.0。

```sql
SELECT key,fullkey,atom FROM json_tree('{"store":{"id":7},"shelf":{"id":9}}')
WHERE key='id' ORDER BY fullkey;
```

```text
key | fullkey | atom
"id" | "$.shelf.id" | 9
"id" | "$.store.id" | 7
```

递归展开后，键名相同的两行各有一条完整路径。只按键筛选适合盘点，写入时还需要知道它属于哪个父对象。

假如货架字段改名为 code，按 id 搜索就只剩仓库。查询能否找到所有编号，还受字段命名变化的影响。

若对象藏在数组里，路径会带下标。数组重新排序后旧路径可能指向别的对象，跨版本修改还要核对实体身份。

---

参考资料 · SQLite 官方文档 [JSON Functions And Operators](https://sqlite.org/json1.html#jtree)
