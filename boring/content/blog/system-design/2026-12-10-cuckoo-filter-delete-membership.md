---
title: "Cuckoo Filter 能删除，为什么不能先查一下再删"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "Cuckoo Filter 支持删除，并不意味着 Contain 返回真就能安全调用 Delete。用可控的指纹碰撞解释误删、近似查询去重导致的漏报，以及为什么真实成员各保留一次成功插入时仍可删除，进一步明确权威成员记录、重复消息和过滤器更新之间必须保持的前提。"
tldr: "Contain 的真值可能是误报，不能证明删除资格；删除要对应当前过滤器里尚未抵消的成功插入，近似查询也不能代替精确去重。"
taxonomies:
  tags: ["数据结构", "概率数据结构"]
keywords: ["Cuckoo Filter", "指纹碰撞", "安全删除", "false positive"]
---

缓存前放一个 Cuckoo Filter，可以先判断键是否值得继续查询。它返回“不存在”时，通常能省一次后端访问；返回“可能存在”时，还得去精确存储确认。

问题出在删除链路：若 `Contain(x)` 返回真，能不能接着 `Delete(x)`？Cuckoo Filter 的原论文和作者实现都为删除规定了成员前提，作者实现还明确提醒，误删可能移除别人的指纹。

## 它记住的是指纹，无法完整辨认键

可以把指纹理解成键的短摘要。不同键可能得到同一个摘要，以此换取紧凑的存储，所以一次指纹命中不能证明原键存在。

Cuckoo Filter 通常给一个键两个候选桶。插入时把指纹放入某个桶，冲突时可能把已有指纹移到它的另一个桶。查询只需检查两个桶内有没有相同指纹。

这里有个很有用的设计：另一个桶可以从当前桶和指纹推导出来。原论文用异或关系表达，即 `i2 = i1 XOR hash(fingerprint)`，桶号计算要落在合法范围内。这样搬动条目时，不需要保存完整键。

代价也在同一处：删除操作看到的是“候选桶里的一个匹配指纹”，并不知道这份指纹最初属于哪个完整键。它不能独立验证调用者想删的对象真的在集合里。

## 一个不存在的键，可以删掉真实成员

设真实集合里只有 x。y 从未插入，但恰好与 x 有相同指纹、相同候选桶。查询 y 会命中 x 留下的指纹，这就是误报。

接着删除 y，过滤器可能移除唯一的匹配指纹。再查仍然真实存在的 x，结果却变成“不存在”。一次允许的误报，被调用者转成了漏报。

下面用一个列表代表两只候选桶内的匹配槽位，主动安排 x、y 碰撞。它只解释删除前提，不实现搬移、容量控制或误报率计算。

```python
# A minimal collision model: x and y share both candidate buckets and fingerprint.
# No relocation, capacity handling or false-positive-rate estimation.
fingerprint = {'x': 7, 'y': 7}
def contains(slots, key):
    return fingerprint[key] in slots
def delete(slots, key):
    if contains(slots, key):
        slots.remove(fingerprint[key])

slots = [fingerprint['x']]
print('absent_y_reported_present:', contains(slots, 'y'))
delete(slots, 'y')
print('x_present_after_delete_y:', contains(slots, 'x'))
assert not contains(slots, 'x')
slots = [fingerprint['x']]
if not contains(slots, 'y'):
    slots.append(fingerprint['y'])
delete(slots, 'x')
print('y_present_after_skipped_add_and_delete_x:', contains(slots, 'y'))
assert not contains(slots, 'y')
slots = [fingerprint['x'], fingerprint['y']]
delete(slots, 'x')
print('y_present_with_two_successful_adds:', contains(slots, 'y'))
assert contains(slots, 'y')
```

运行结果：

```text
absent_y_reported_present: True
x_present_after_delete_y: False
y_present_after_skipped_add_and_delete_x: False
y_present_with_two_successful_adds: True
```

第二个失败更容易被忽略：应用为了去重，插入 y 前先查一下；因为得到误报，就跳过插入。此后精确集合可能有 x、y 两个成员，过滤器却只有一份指纹。删除真实成员 x 后，y 也失去了表示。

因此，近似查询既不能单独决定“可以删除”，也不能单独决定“可以省掉一次真实插入”。后一个决定同样需要精确的去重依据。

## 碰撞本身并不破坏删除

假设 x、y 都成功插入，且每次插入都保留了对应的一份指纹，那么两个桶里会有两份相同指纹。删除 x 时，删掉其中任何一份，仍剩一份可供 y 命中。

这正是程序最后一段展示的情况。删除不必知道自己删的是“x 的那一份”还是“y 的那一份”；它需要保证剩余真实成员仍有足够的表示。相同指纹的条目若在某个桶相遇，根据候选桶推导关系，它们的另一候选桶也一致，这让这种交换保持成立。

不能据此无限重复插入同一个键。容量有限，候选桶也有限，插入可能失败。应用需要处理插入接口的返回状态，不能把“调用过 Add”视为“已经成功加入”。

## 删除前，需要哪一种确定性

“数据库里有这个键”可以是成员依据的一部分，但如果过滤器异步更新、刚重建或已经落后，仅凭数据库记录仍不能证明当前这份过滤器拥有待删的表示。

所需前提更具体：删除要与当前过滤器中一份尚未被抵消的成功插入对应。相同删除消息重放两次，也可能多删一次匹配指纹；键删除后重新插入时，旧删除消息又可能与新的成员生命周期混淆。

这不意味着每次查询都必须维护一张昂贵的完整镜像。可以依赖已有的权威成员数据、顺序化的更新流或其他精确状态，但必须说明它们怎样维持这个对应关系。原论文讨论的外部记录也承担了类似职责；过滤器的布尔值不能自己担任这份记录。

把数据库删除与过滤器删除拆成两次写入，还会产生失败窗口。怎样处理并发、重试、崩溃与重建属于系统协议，需要另行设计。单纯交换两次写入的先后顺序，并不能让它们自动具有原子性。

## 后端仍有完整键，和裸过滤器是两种保证

有些示例在指纹命中后，还会按偏移读取后端记录并核对完整键。这种组合能在查询路径上排除误报。对外提供精确查询的是“过滤器加后端校验”整个流程，短指纹本身仍会碰撞。

如果系统要求负查询可以直接跳过精确存储，那么漏报会让真实数据失去读取机会。验收时应主动构造碰撞键，再覆盖误删不存在成员、误报跳过插入、删除重放和插入失败。随机样本未碰到冲突，只能说明那次样本没触发问题，不能替代这些前提检查。

## 出处

- Bin Fan、David G. Andersen、Michael Kaminsky、Michael D. Mitzenmacher：[Cuckoo Filter: Practically Better Than Bloom](https://www.cs.cmu.edu/~binfan/papers/conext14_cuckoofilter.pdf)，候选桶、重复插入与删除设计。
- 作者实现：[efficient/cuckoofilter](https://github.com/efficient/cuckoofilter)，README 的 `Contain` 与 `Delete` 前提。
- 实现对照：[CuckooFilter](https://github.com/begeekmyfriend/CuckooFilter)。后端完整键校验的示例不能直接作为裸过滤器精确性的证明。碰撞列表模型为合成示例，没有复用实现代码。
