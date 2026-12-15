---
title: "用户没传昵称，怎么就把旧昵称清空了？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "更新个人资料时，没传昵称、明确清空昵称和传错类型，提取后都可能被当成空白。用 SQLite 分辨路径状态，再把开关、附件和颜色数组放进更新请求，检查写回以后哪些内容应该保留。"
tldr: "先查 JSON 路径的类型，再决定保留、删除、更新或拒绝。合并补丁会整体替换数组，局部修改要明确到数组下标。"
taxonomies:
  tags: ["SQL", "SQLite", "JSON 类型与局部更新"]
keywords: ["SQLite JSON","json_type","json_extract","json_patch"]
slug: "sqlite-json-missing-null-and-patch"
draft: false
---

用户没传昵称，怎么就把旧昵称清空了？假设编辑资料的页面允许单独改头像，客户端只发改过的字段。后端读取昵称得到空值，照例把昵称列也更新了。用户换完头像，原来填好的名字一起消失了。

在这条接口上，没传字段表示保持原样，传了 `null` 表示删除昵称，传字符串表示写入新值。其他类型先拒绝。空字符串暂时允许。把约定写清后，会发现只取出昵称还缺一项信息。

## 空值是从哪里来的

下面几段查询在 SQLite 3.55.0 独立运行。假定请求都是有效的 JSON 对象，且同名键只出现一次。先保留原有资料，给它试五种补丁。`quote` 把字符串加上引号，这样能分清文本和空值。

```sql
WITH patch(id,p) AS (
  VALUES (1,'{}'),(2,'{"nick":null}'),(3,'{"nick":"new"}'),
         (4,'{"nick":""}'),(5,'{"nick":7}')
), checked AS (
  SELECT id,p,json_type(p,'$.nick') AS k,
         json_extract(p,'$.nick') AS x FROM patch
)
SELECT id,quote(k) AS kind,quote(x) AS value,
       CASE WHEN k IS NULL THEN '{"nick":"old"}'
            WHEN k='null' THEN '{}'
            WHEN k='text' THEN json_set('{"nick":"old"}','$.nick',x)
            ELSE 'reject' END AS result
FROM checked ORDER BY id;
```

```text
id | kind | value | result
1 | NULL | NULL | {"nick":"old"}
2 | 'null' | NULL | {}
3 | 'text' | 'new' | {"nick":"new"}
4 | 'text' | '' | {"nick":""}
5 | 'integer' | 7 | reject
```

第一行和第二行的 `value` 一样，`kind` 却不同。路径不存在，`json_type` 交出 SQL 空值。路径存在，里面填了 JSON 的空值，函数交出四个字母组成的文本 `null`。这时才有足够的信息决定保留还是删除。

如果拿 `coalesce` 给提取值补上旧昵称，第一行能修好，第二行的清空请求却永远不会生效。若改成给两行都补空字符串，第一行又把旧值抹掉，还会和第四行混在一起。空字符串究竟要不要接受，可以调整字符串分支，不必改变缺席时的处理。

演示里旧资料只有昵称。实际对象还有头像和偏好设置时，删除分支应对原对象调用 `json_remove` 去掉对应路径，不能把整份资料写成空对象。拒绝也要停在校验阶段，结果里那个 `reject` 仅供观察。

## 开关和附件也得带着类型读

```sql
WITH src(id,p) AS (
  VALUES (1,'{"on":true,"files":[]}'),
         (2,'{"on":1,"files":{}}'),
         (3,'{"on":"1"}')
)
SELECT id,quote(json_extract(p,'$.on')) AS flag,
       json_type(p,'$.on') AS flag_type,
       json_type(p,'$.files') AS files_type,
       json_array_length(p,'$.files') AS n
FROM src ORDER BY id;
```

```text
id | flag | flag_type | files_type | n
1 | 1 | true | array | 0
2 | 1 | integer | object | 0
3 | '1' | text | NULL | NULL
```

第一行真值和第二行数字都取出一。如果只检查 `flag=1`，数值也能打开开关。接口若只收布尔值，可以检查类型是否属于 `true` 和 `false`。附件长度也有类似问题，空数组和空对象都会给出零。要证明“用户提交了一份空附件清单”，还得确认类型是数组。

金额字段尤其容易在这里出错。`json_extract` 遇到带引号的数字会给出文本。拿它和整数门槛直接比较，文本可能因为存储类别排在数值之后而通过。若要求整数分，JSON 类型和提取值的范围都得检查。

## 只改第一项颜色，蓝色怎么也没了

假设界面允许把配色的第一项改成绿色，其他颜色原样保留。客户端可能寄来一份只有绿色的数组，也可能只告诉服务端改第零项。两种写法放到同一个旧对象上，结果差了一项。

```sql
WITH base(j) AS (VALUES ('{"colors":["red","blue"]}'))
SELECT json_patch(j,'{"colors":["green"]}') AS merged,
       json_set(j,'$.colors[0]','green') AS edited
FROM base;
```

```text
merged | edited
{"colors":["green"]} | {"colors":["green","blue"]}
```

合并补丁会处理对象里的各个键，碰到数组却是整组替换。若只改一个位置，得确认数组仍是用户打开编辑器时看到的次序。假如别人刚删掉红色，第零项已经变成蓝色。就算 SQL 完全按要求执行，仍可能改错对象。

一次删多个位置也有次序。要删掉原数组里的第一张和第三张图，从较大的下标开始，前面的下标才不会跟着移动。追加可以用 `$[#]` 表示当前末尾。传入整段新数组时，普通文本参数会被当作字符串，确认内容合法后可用 `json(...)` 解析，让构造函数收到数组。

附件展示还有一个细节。把数组交给 `json_each` 展开，空数组没有元素。如果直接用内连接取数据，用户这行也会消失。要在结果里显示“零个附件”，可以保留左侧的资料行，左连接展开结果，数右侧非空的数组下标。数整行会把那行补出来的空位置也算进去。这样做的前提仍然是附件类型已经校验过，否则原本传错格式的空对象也会被展示成零个附件。

给这条接口做回归时，除了核对用户刚刚改掉的那一项，还要读回一项他没动过的值。换头像后昵称仍在，第一种请求才算处理完整。

## SQLite 参考资料

[JSON 类型与修改函数](https://www.sqlite.org/json1.html)、[表达式和类型转换](https://www.sqlite.org/lang_expr.html)。
