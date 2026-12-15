---
title: "Shutdown 超时返回了，为什么请求处理还在继续"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "Go HTTP Server 的 Shutdown 达到截止时间后会返回错误，但不会因此自动结束所有处理函数。沿着停止监听、等待活跃请求、宽限期耗尽和进程退出解释各自的责任，说明 Close、Context 取消以及 WebSocket 等连接为何需要单独安排收尾。"
tldr: "Shutdown 的 context 限制等待时间，不是所有业务代码的强制终止开关。main 要等待收尾流程；超时后的关连接与取消工作也要显式设计。"
taxonomies:
  tags: ["Go", "HTTP", "优雅退出"]
keywords: ["go-shutdown-deadline", "Go", "HTTP", "优雅退出"]
---

程序给 `Shutdown` 传入一个五秒超时的 context。五秒后它返回 `context deadline exceeded`，某个 handler 却仍在计算。日志看起来像“优雅退出失效”。

实际上，超时首先结束的是这次等待。它没有承诺在第五秒强制终止所有处理函数。

## Shutdown 按什么顺序收尾

Go 文档说明，`Server.Shutdown` 的顺序是关闭监听器、关闭空闲连接，接着等待活跃连接变为空闲并关闭。如果提供的 context 在过程完成前到期，就返回对应错误。[1]

这个设计允许已接收的请求继续完成，因此它不会在调用开始时把活跃连接一律打断。等待的 context 也不应被误认为自动传递给所有 handler 的业务 context。

```text
停止接纳新连接
关闭空闲连接
等待活跃请求结束
    等到了：完成优雅关闭
    宽限期耗尽：Shutdown 返回 context 错误
```

最后一行还需要应用决定下一步。

## ListenAndServe 返回，不代表收尾也结束

调用 Shutdown 后，Serve、ListenAndServe 等会及时返回 `ErrServerClosed`。文档特别要求程序继续等待 Shutdown 返回，避免 main 先结束。[1]

一个常见错误是把 Shutdown 放进后台 goroutine，主流程看到 ListenAndServe 返回后立刻退出。操作系统随后结束进程，五秒宽限期根本没有被完整执行。

退出确认应该覆盖整个收尾流程，而不是只覆盖“入口监听已关闭”。如果还要等待业务后台任务或写日志队列，它们也需要被纳入应用的完成条件。

## 宽限期耗尽以后，要选择强制到哪一层

一种策略是在 Shutdown 未能完成时调用 `Server.Close`，关闭由服务器管理的活跃网络连接。但关闭连接仍不等于在任意指令处终止 handler。

handler 如果正在与请求 context 无关的计算、外部调用或自建 goroutine 中工作，需要它自己的取消协议。Go 的 cancel 本身也不等待工作停止，因此发出业务取消之后，是否还等待完成确认，需要另行决定。[2]

设计时可以把结果区分成：监听已关闭、受管理连接已结束、业务工作已退出。这些状态可能依次发生，也可能有某一层无法在预算内完成。不能因为其中一项成功，就把日志写成全部停止。

如果进程最终会被外部管理器强制结束，还应让内部收尾预算短于整体可用期限，给必要的错误报告和退出动作留出空间。具体时长取决于部署配置，五秒只是这里的示例。

## WebSocket 等连接，需要自己的退出协议

Shutdown 不会关闭或等待已经 hijack 的连接，例如 WebSocket。文档要求调用方单独通知这些长连接并等待它们结束；`RegisterOnShutdown` 可以用于发起通知。[1]

注册回调也不等于自动等待回调中启动的后台工作完成。对于连接注册表、消息循环和其他长寿任务，需要应用自己的汇合机制。

调用过 Shutdown 的 Server 还不能拿来重新 Serve。若退出策略允许重启服务入口，应创建新的生命周期，而不是把同一个 Server 对象视为随时可恢复的开关。

排查“超时之后还在运行”时，先确认剩下的是哪一层：活跃连接、handler 业务、hijack 长连接，还是独立后台任务。找准归属，才能决定该关闭什么、通知谁，以及由谁确认退出。

## 来源

[1] Go 标准库：[net/http — Server.Shutdown、Close、RegisterOnShutdown](https://pkg.go.dev/net/http#Server.Shutdown)。

[2] Go 标准库：[context — CancelFunc](https://pkg.go.dev/context#CancelFunc)。
