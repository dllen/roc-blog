---
title: "终端 ulimit 已经调大，为什么服务仍然 Too many open files"
date: "2026-12-10"
description: "在终端执行 ulimit 后，新开的命令显示上限变大，已经运行的服务却仍然报 Too many open files。这个现象通常并不矛盾：资源限制属于进程，新 shell 的设置只影响相应的继承链。要解释服务的实际行为，应先找到它正在使用的限制，而不是只看操作终端的值。"
tldr: "shell 的新限制不会自动改写已运行服务；进程 EMFILE 与系统 ENFILE 也要分别定位。"
taxonomies: {"tags": ["系统", "文件描述符"]}
keywords: ["文件描述符", "系统", "终端 ulimit 已经调大"]
draft: false
slug: "linux-process-file-descriptor-limit"
extra:
  update_date: "2026-12-10"
aliases:
  - "/blog/linux-process-file-descriptor-limit/"
---

在终端执行 ulimit 后，新开的命令显示上限变大，已经运行的服务却仍然报 Too many open files。这个现象通常并不矛盾：资源限制属于进程，新 shell 的设置只影响相应的继承链。要解释服务的实际行为，应先找到它正在使用的限制，而不是只看操作终端的值。

## 看目标进程，不看旁边的 shell

Linux getrlimit 文档说明，shell 的资源限制会被它创建的进程继承。[1] 一个由服务管理器启动、早已运行的进程，不会因为后来另一个终端修改了自身设置，就自动得到相同修改。

服务启动方式因此很重要。配置应落实到实际创建它的管理器或父进程，并核对运行进程的限制；如果采用能直接修改进程限制的管理方式，也应核对是否确实作用于目标进程。不要仅根据配置文件已保存判断生效。

RLIMIT_NOFILE 的精确定义是允许打开的文件描述符编号上界加一，相关分配超过限制会产生 EMFILE。[1] 它不是只统计普通文件，套接字和管道等也会消耗描述符。

## EMFILE 与 ENFILE 要分开

open 文档分别描述了进程描述符限制与系统范围打开文件限制对应的错误。[2] 如果根因在系统范围，只提高某个进程的上限不一定有用；如果只有单个进程持续增长，也不应立即修改整个系统来掩盖未释放的资源。

描述符数量增长可能来自正常连接规模，也可能来自异常路径没有关闭。可以把不同类型描述符的增长趋势，与连接生命周期、重试和关闭行为对照。

提高上限可以支持合理负载，但它还需要与可用内存、连接容量和下游限制协调。若数量会无界增长，调大上限只会改变故障发生的时间。验收既要看限制是否真正生效，也要看资源是否在工作结束后归还。

参考资料：

[1] [Linux man-pages：getrlimit(2)](https://man7.org/linux/man-pages/man2/getrlimit.2.html)
[2] [Linux man-pages：open(2)](https://man7.org/linux/man-pages/man2/open.2.html)
