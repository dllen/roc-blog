---
title: "锁文件删掉再建，为什么两个进程都能拿到锁"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "本地脚本已经使用 flock，为什么删除锁文件后仍可能出现两个持锁者？沿着路径名、打开文件引用和锁的生命周期，解释旧文件与新文件如何同时存在，再用一个可运行的最小示例重现对象分裂，给出保持稳定锁文件、检查返回码和处理描述符继承的做法。"
tldr: "flock 保护打开的文件对象；unlink 再创建会产生新的对象，让旧文件等待者与新文件持锁者并行。稳定保留锁文件，比退出时删除它更适合这套协议。"
taxonomies:
  tags: ["Linux", "并发", "Shell"]
keywords: ["flock", "unlink", "锁文件", "文件描述符"]
---

定时脚本已经调用了 `flock`，结束时再用 `trap` 删除锁文件，看起来既能互斥，又不留垃圾。但在另一个进程已经打开旧文件、等着拿锁时，删除再创建同名文件，可能让两个参与者分别持锁并同时工作。

Linux 的 `flock(2)` 与 `unlink(2)` 手册提供了理解这个问题的两个关键事实：锁关联打开文件描述，而删除路径名不会让所有已打开引用立即失效。

## 同一个名字，未必还是同一个对象

可以把路径名理解成找到文件的入口。进程通过这个入口打开文件后，获得一个文件描述符，内核据此找到对应的打开文件描述。路径名之后被移除，不会自动撤销这个已打开的引用。

`flock` 根据打开的文件来协调互斥。它不会在某个全局字符串表里登记“所有叫 job.lock 的东西只能有一个持有者”。新建同名文件后，新打开操作可能已经指向另一份文件。

在普通 Linux 本地文件系统上，可以按下面的顺序出问题：

| 时刻 | A | B | C |
|---|---|---|---|
| 1 | 打开旧文件并持有排他锁 | | |
| 2 | | 打开旧文件，获取锁被阻塞 | |
| 3 | 删除旧文件的路径名 | 仍引用旧文件 | |
| 4 | | | 按相同路径创建新文件，锁住新文件 |
| 5 | 释放旧文件的锁 | 得到旧文件的锁 | 仍持有新文件的锁 |

第五步里，B、C 都成功拿到排他锁，因为它们锁的是两份不同文件。若保护的业务资源却相同，互斥就已经失效。

即使 A 把“释放锁”和“删文件”换个顺序，也无法仅靠这两步消除风险。B 可能在旧文件被删之前就已经打开它。要解决的是参与者使用同一份锁对象，而不只是调整退出时的清理顺序。

## 用三个独立 open 看清分裂

下面的程序在支持 `fcntl.flock` 的 Unix 环境中运行，使用临时文件，不修改系统锁目录。它用同一进程内的三个独立 `open` 代表三份打开引用，以确定顺序展示对象关系；没有模拟线程调度或跨进程性能。

```python
import fcntl
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / 'job.lock'
    with path.open('a+') as a, path.open('a+') as b:
        fcntl.flock(a, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            fcntl.flock(b, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('same_file_b_blocked:', True)
        else:
            raise AssertionError('independent open should conflict')
        path.unlink()
        with path.open('a+') as c:
            fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
            print('new_file_c_locked_while_a_locked:', True)
            fcntl.flock(a, fcntl.LOCK_UN)
            fcntl.flock(b, fcntl.LOCK_EX | fcntl.LOCK_NB)
            print('old_file_b_and_new_file_c_both_locked:', True)
```

运行结果：

```text
same_file_b_blocked: True
new_file_c_locked_while_a_locked: True
old_file_b_and_new_file_c_both_locked: True
```

第一次 B 申请失败，说明同一份文件上的两个独立打开引用会发生锁冲突。删除后创建 C，C 可以在 A 仍持锁时取得新文件的锁。A 释放之后，B 又取得旧文件锁，此时 B、C 同时成功。

这段运行验证的是当前 Unix 环境的 `fcntl.flock` 行为。Linux 的打开文件描述、`unlink` 与锁释放语义由上述手册支持；这个程序没有运行 util-linux 的 `flock` 命令，也没有覆盖 NFS 或 SMB。

## 让锁文件稳定存在

使用 `flock` 的脚本通常可以保留锁文件，正常退出时靠关闭对应引用释放锁。文件存在本身，不表示锁仍被持有。

下面的脚本需要 Bash 和 util-linux `flock`。`LOCK_FILE` 应指向事先选定的、所有参与者一致使用的稳定路径，父目录由可信主体管理：

```bash
#!/usr/bin/env bash
set -u
: "${LOCK_FILE:?set LOCK_FILE to a stable lock file}"

exec 9>>"$LOCK_FILE" || exit 1
flock -n -E 75 9 || exit "$?"

# 把需要保护的前台工作放在这里。
printf '%s\n' 'protected work'
```

`-n` 表示拿不到锁就返回，`-E 75` 把锁冲突的退出码设成 75。打开文件失败和其他 `flock` 错误也必须终止，不能把一切失败都解释成“已有实例”。返回码要紧接着检查：插入一条成功的 `trap` 或日志命令后再读 `$?`，读到的就可能是后者状态。

这里不注册删除锁文件的退出动作。追加打开用于避免先截断文件，但互斥依赖的是锁，和文件里有没有 PID、能不能看到内容无关。所有访问相同资源的脚本，也需要采用兼容的锁协议并使用同一份文件。

## 进程退出，不总等于最后一个引用关闭

Linux 的 `flock` 锁与打开文件描述关联。`fork` 或 `dup` 产生的重复描述符可能引用同一锁；显式解锁，或所有相关描述符都关闭，才会解除对应锁。

因此，脚本启动后台子进程，子进程继承锁描述符后，父脚本退出不一定立即释放锁。需要把后台任务是否属于临界区说清楚：属于，就把它的完成纳入持锁范围；不属于，就安排它不继承相应描述符。util-linux 的命令包装形式提供 `--close`，但应按该形式的父子进程关系使用，不能不看语法就复制到任何模式里。

`flock` 在普通本地文件系统上属于协作式锁；不获取它的程序仍可能访问业务资源。网络文件系统对锁的支持和交互还可能不同，不能直接套用本地结论。

另有一类协议以“成功创建目录”或“锁文件是否存在”表示占用。那类协议需要自己的删除和失效恢复规则。不能把它的清理动作接到 `flock` 上，也不能反过来宣称所有锁文件都永远不能删除。

如果确需更换锁文件，先停止并排空所有参与者，包括已经打开旧文件的等待者，再统一切换对象。单凭目录里文件还在，就判断它是“残留锁”并删除，正好可能制造上面的分裂。

## 出处

- Linux man-pages：[flock(2)](https://man7.org/linux/man-pages/man2/flock.2.html)，打开文件描述、独立打开、继承和文件系统边界。
- Linux man-pages：[unlink(2)](https://man7.org/linux/man-pages/man2/unlink.2.html)，删除名字与已打开文件的生命周期。
- util-linux：[flock(1)](https://man7.org/linux/man-pages/man1/flock.1.html)，非阻塞、冲突退出码及 `--close`。
- 问题起点：[Linux Lock Files](https://dmorgan.info/posts/linux-lock-files/) 与 [Ensure Only One Instance of a Bash Script Is Running](https://www.baeldung.com/linux/bash-ensure-instance-running)。这里重新推导删除时序，没有沿用退出时删除锁文件的做法。
