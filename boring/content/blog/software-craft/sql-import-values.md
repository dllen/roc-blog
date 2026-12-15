---
title: "价格导进 SQLite，九元怎么过了十元的筛选？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "价格字段原样按文本入库，九元也通过了十元门槛。把指数、十六进制写法、空白和尾缀一起送进 SQLite，观察比较与转换各自接受什么，再设计一条能留下拒绝理由的整分金额导入规则。"
tldr: "转换成功不能证明输入符合约定。保留原始文本，明确空白和数字范围，格式通过后再转整数分，用拒绝清单追溯异常行。"
taxonomies:
  tags: ["SQL", "SQLite", "文本清洗与数值类型"]
keywords: ["SQLite CAST","文本比较","GLOB","金额校验"]
slug: "sql-import-values"
draft: false
---

价格导进 SQLite，九元怎么过了十元的筛选？假设门店把价格按元导出，先以原始文本入库。价签上写的是 `9` 和 `12`，查询写的是大于 `10`，两条记录居然都在。试着加一个整数转换，九元没了，`12元起` 又进来了。

这两次查询都很容易解释。更值得追问的是，导入过程究竟允许价格栏里出现哪些字符。

## 一个九，三种比较

先看一组很小的实验。下面的代码块都能在 SQLite 3.55.0 的空白数据库里单独运行。`quote` 让文本外面的单引号显出来，方便看清原始输入。

```sql
WITH price(raw) AS (VALUES ('9'),('12'),('2'),('020'))
SELECT quote(raw) AS input, raw>'10' AS text_gt,
       raw>10 AS mixed_gt,
       CAST(raw AS INTEGER)>10 AS int_gt
FROM price ORDER BY raw;
```

```text
input | text_gt | mixed_gt | int_gt
'020' | 0 | 1 | 1
'12' | 1 | 1 | 1
'2' | 1 | 1 | 0
'9' | 1 | 1 | 0
```

第一种都是文本，按这里的默认二进制排序，`9` 的首字符在 `1` 之后。`020` 虽然表示二十，却因为第一位是零被排在十之前。第二种更容易看错。这里的 `VALUES` 表达式没有给这一列指定数值转换规则，文本与整数直接比较，文本存储类别排在数值之后，连 `2` 也通过了。

如果实际表把价格列声明为 `TEXT`，列的类型亲和性会影响比较。它能让另一侧的数值先转成文本。这时写成 `price > 10` 也可能回到第一种比较。排查时要同时看列声明、表达式和 `typeof` 读到的实际存储类别。把一列值抄进临时查询，若顺手去掉了列声明，原来的条件未必还按相同方式工作。

## 转成整数，剩下的字到哪儿去了

```sql
WITH src(id,raw) AS (
  VALUES (1,'12元起'),(2,'3e2'),(3,'0x10'),(4,'-'),(5,'0')
)
SELECT quote(raw) AS input, CAST(raw AS INTEGER) AS i,
       CAST(raw AS NUMERIC) AS n
FROM src ORDER BY id;
```

```text
input | i | n
'12元起' | 12 | 12
'3e2' | 3 | 300
'0x10' | 0 | 0
'-' | 0 | 0
'0' | 0 | 0
```

整数转换读到可用的整数前缀就能交出结果。`3e2` 在整数列只剩三，按数值解释时才读出三百。SQL 源码里的 `0x10` 可以表示十六，运行时收到同样的文本，读到字母就停了。破折号连数字前缀都没有，转换后和合法零价同样是零。

假设破折号代表还没定价。只保留转换后的数值，第二天便很难找回这批未定价商品。把它们送去算均价，还会让一批商品凭空成了免费赠品。

## 给整分金额写一条窄规则

换一种明确的交付约定。上游直接给整数分，只允许一到九位半角数字，可以有前导零，允许两端有普通空格。价格超过十元意味着大于一千分。先判定每行是否符合约定，暂时把拒绝原因和通过的金额放在同一张表里。

```sql
WITH src(id,raw) AS (
  VALUES (1,' 0900 '),(2,'1200'),(3,'12元起'),(4,'0'),
         (5,'3e2'),(6,'1200'||char(9)),(7,''),(8,NULL)
), clean AS (
  SELECT id,raw,trim(raw) AS x FROM src
), checked AS (
  SELECT id,x,
    CASE WHEN raw IS NULL OR x='' THEN 'missing'
         WHEN typeof(raw)<>'text' OR instr(x,char(0))>0 THEN 'invalid'
         WHEN x GLOB '*[^0-9]*' THEN 'invalid'
         WHEN length(x)>9 THEN 'too_long'
         ELSE 'ok' END AS status
  FROM clean
)
SELECT id,status,
       CASE WHEN status='ok' THEN CAST(x AS INTEGER) END AS cents
FROM checked ORDER BY id;
```

```text
id | status | cents
1 | ok | 900
2 | ok | 1200
3 | invalid | NULL
4 | ok | 0
5 | invalid | NULL
6 | invalid | NULL
7 | missing | NULL
8 | missing | NULL
```

`GLOB` 里的方括号匹配一个不在零到九范围内的字符，前后两个星号允许它出现在任意位置。把模式写成 `[0-9]*`，只要求第一位是数字，后面的星号可以吞下任意文字。空串又不含违规字符，必须单独拦住。示例也排除了内嵌零字符，避免部分文本函数提前停下。

第六行末尾是制表符，默认 `trim` 不会清掉它。若供应商明确允许制表符，可以在修剪时列出接受的字符。不要顺手加上货币前缀。修剪的第二个参数是一组可反复移除的字符，无法保证只删完整前缀一次。

约定价格用整数分还有另一个好处。三角钱扣一角再扣两角，用三十减十减二十得到精确的零。直接用二进制浮点数表示这些小数，运算后有可能剩下一点极小的尾差。若上游给的是带小数的元，不能直接拿这段整数规则去截小数。应另外约定小数位数和舍入方法，再转换成分。

最后只从通过的记录里取 `cents > 1000`，留下二号。四号是合法的零，五号还得由供应商解释。原始内容和拒绝原因随批次保留，下次对方确定指数确实是合法写法，才能找到需要重算的那几行。

## SQLite 参考资料

[存储类别和比较规则](https://www.sqlite.org/datatype3.html)、[表达式和类型转换](https://www.sqlite.org/lang_expr.html)、[SQLite 内置函数](https://www.sqlite.org/lang_corefunc.html)。
