---
title: "Python 线程池报错后，没收到结果的任务能重跑吗？"
date: 2026-12-13
draft: false
extra:
  update_date: 2026-12-13
description: "把 A、B、C 三条记录交给同一个工作线程，让 B 固定报错。只改分块大小，调用方收到的结果就和实际写入的记录对不上。沿着 CPython 源码找出差异发生在哪一步，再决定哪些任务可以安全补跑。"
tldr: "分块会改变异常截断的位置。没有收到返回值的记录可能早已写入，补跑前要看目标端能否确认结果或识别重复操作。"
taxonomies:
  tags: ["Python", "并发", "批处理"]
keywords: ["ThreadPool", "imap_unordered", "chunksize", "任务重试"]
---

把三条记录 A、B、C 交给线程池。B 报错了，调用方一个成功结果都没收到。现在手里有一份输入清单，还有一份空白的成功清单。

如果用两份清单做差，三条都该补跑。可在下面这次实验里，目标端已经有了 A 和 C。

这个现象只用**一个工作线程**就能复现。先把多个线程争抢任务这件事排除掉，看看一条记录从开始执行到被调用方确认，中间经过了什么。

## 同一个错误，三份不同的账

用 Python 标准库的 `multiprocessing.pool.ThreadPool`。它的 `imap_unordered` 返回一个迭代器，调用方从里面取结果。`chunksize` 决定每次把多少个输入分在一起交给工作线程。

下面用列表追加模拟写入，B 在写入前抛出异常。三份列表分别记录进入函数、写入成功、调用方取到结果。捕获第一次异常后就停止取结果，等线程池处理完已提交的工作再看三份记录。

```python
from multiprocessing.pool import ThreadPool

def run(size):
    started, written, received = [], [], []

    def save(key):
        started.append(key)
        if key == "B":
            raise ValueError(key)
        written.append(key)
        return key

    with ThreadPool(1) as pool:
        results = pool.imap_unordered(save, "ABC", chunksize=size)
        try:
            for key in results:
                received.append(key)
        except ValueError as exc:
            print("failed", exc)
        pool.close()
        pool.join()
    print(size, started, written, received)

run(3)
run(2)
run(1)
```

在 CPython 3.15.3 上运行，三次都打印了 `failed B`。把随后打印的列表压成一张表，空格表示记录之间的分隔。

| 每块条数 | 进入函数 | 已写入 | 调用方已收到 |
|---|---|---|---|
| 3 | A B | A | 空 |
| 2 | A B C | A C | 空 |
| 1 | A B C | A C | A |

先看前两行。调用方看见了完全一样的事情，连异常里的键都是 B。**只凭这两份空白的成功清单，连 C 有没有执行过都判断不了。**

## A 的返回值去了哪里

翻到 [CPython 的 pool.py](https://github.com/python/cpython/blob/v3.15.3/Lib/multiprocessing/pool.py)，从 `Pool.imap_unordered` 往下追。块长大于 1 时，`_get_tasks` 把连续输入切成一组组元组。工作线程拿到一组，调用 `mapstar`。它的核心只有一行。

```python
return list(map(*args))
```

对第一组 A、B 来说，相当于让 `list` 依次收集 `save("A")`、`save("B")` 的返回值。

A 写进了列表，函数也返回了 A。接着 B 抛异常，整个结果列表没能构造完成。工作线程的 `worker` 捕获异常，往回送的是这一组的失败信息。刚才写进去的 A 留在原地，调用方却拿不到那半截列表。

块长为 3 时，C 还排在同一次 `map` 里。执行到 B 就停了，根本轮不到 C。块长为 2 时，C 单独占下一组。工作线程交出上一组的异常后可以继续取活，C 也就写进去了。

这解释了两个空白格背后的差别。A 的结果在组内收集时丢了。C 在第二行已经单独算完，只是调用方遇到前面的异常后退出了循环。

## 把块长改成 1，能放心补跑了吗

再看最后一行。块长为 1 时，源码会把每条输入单独交给工作线程。A 的结果这次送到了调用方。用输入减去成功清单，剩下 B 和 C。

照这个清单补跑，C 仍会被写第二次。

可以再做一个很小的改动。把 `written.append(key)` 这一整行移到 `if key == "B":` 上面，保持两行缩进相同。现在连异常里点名的 B 都已经写进去了。异常告诉你的是函数在哪一步没能正常返回。要判断能否重试，还得知道那一步发生在写入之前还是之后。

这也是为什么调线程数解决不了这个例子。即使把所有工作排成一条直线，执行、写入、收到回执仍有三个不同的时刻。

## 如果现在就要恢复这批数据

假设每个输入都有稳定的操作编号。上一轮写入全部结束后，就可以拿着操作编号到目标端核对。拿表中第二行来说，如果目标端能权威地确认 A 和 C 已生效、B 未生效，修复 B 的错误后就只需补 B。实验里的 `written` 列表给了我们这种观察能力。

实际系统里，“按编号查不到”有时只表示读到了一份旧副本，或者前一次请求还在路上。此时把状态留作未知更稳妥。若目标端能把操作编号去重和业务写入放进同一次原子提交，重试时沿用原编号，才有办法让它辨认出同一次操作。每次重试都发一个新编号，这层保护也就失效了。

纯计算的取舍简单得多。假如任务只计算文件摘要，输入固定，重复计算也负担得起，整批重算很合理。换成给账户追加一笔积分，恢复脚本最值得先查的那一列，就从“收到了哪些返回值”变成了“哪些操作编号已经入账”。

这里的分块细节限定在上面实测的实现。其他线程池即使也有同名参数，仍要单独看它怎样提交任务、交付异常。可对照 [Python 标准库的进程池和线程池接口说明](https://docs.python.org/3/library/multiprocessing.html#module-multiprocessing.pool)。
