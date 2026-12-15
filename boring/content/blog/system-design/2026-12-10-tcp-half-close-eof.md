---
title: "TCP 读到 EOF 后，为什么还能把响应发回去"
date: "2026-12-10"
draft: false
extra:
  update_date: "2026-12-10"
description: "TCP 接收返回空字节，结束的是对方发送方向，未必意味着本端已经不能发送。通过一个真实回环请求与响应，说明半关闭、缓冲数据和 EOF 的先后关系，区分 shutdown、close、连接重置与超时，并解释为什么成功发送响应仍不能证明对端业务已经完成。"
tldr: "正常半关闭允许两个方向分别结束：对方发完并被读尽后，本端收到 EOF，仍可在开放的发送方向返回响应；业务成功还需要协议层确认。"
taxonomies:
  tags: ["TCP", "网络编程", "Linux"]
keywords: ["TCP EOF", "半关闭", "SHUT_WR", "应用层确认"]
---

TCP 服务端不断接收请求，直到 `recv(4096)` 返回 `b''`。它此时还能发回一个结果吗？可以，前提是自己的发送方向仍然可用。对方结束发送，不会自动把两个方向一起关闭。

RFC 9293 关于连接关闭与半关闭的说明，以及 socket API 的 `shutdown` 语义，能把这个看似反常的行为解释清楚。

## 把一条连接看成两个独立结束的方向

客户端把请求发送完后，可能还需要等服务端计算结果。此时它想表达的是“请求没有更多字节了，我仍然愿意接收响应”。

在直接使用 socket 的程序里，`shutdown(SHUT_WR)` 对应关闭自己的发送方向。此前发送的数据会先按 TCP 的字节流语义处理，接收方向仍然开放。服务端可以把已有请求读完，在读到对方正常结束发送的 EOF 后，再发送结果。

TCP 用 FIN 表示一个方向没有后续数据。它在字节流里有顺序，所以“对方发送了 FIN”与“本次 recv 马上返回空”之间，还可能隔着尚未被应用读走的数据。接收端需要先读尽这些数据，之后才看到正常结束。

这个状态叫半关闭：连接的一个方向已经结束，另一个方向还可以传输。两端随后各自关闭剩余方向，才完成整体的正常关闭过程。

## 空字节、暂时没数据和错误要分开

对 TCP 流套接字，使用正数缓冲区长度接收时，EOF 返回零长度结果；它表示这个接收方向已经正常结束。示例里固定调用 `recv(4096)`，避开了零长度接收请求本身的歧义。

这和暂时没数据不同。阻塞接收通常会等待，非阻塞接收在暂时不可读时通常报告“需要稍后重试”，设置超时后也可能抛出超时错误。不能把这些情况统统转成空字节，否则应用会把慢网络当成请求结束。

UDP 则允许零长度数据报，所以不能把这条 TCP 判断原样套到数据报协议上。

连接被重置是另一类事件。RST、超时和写入错误都不应包装成“对方正常发完了”。应用需要保留正常结束与异常失败的区别，才能决定已经接收的内容是否足够处理。

## 一个真正等待 EOF 才返回的服务端

下面是一个只接受一条连接的原始 TCP 协议示例：客户端发送 `hello`，半关闭发送方向；服务端读到 EOF 后回送 `ACK:hello`，再结束自己的发送。它使用 IPv4 回环和系统自动分配的端口，每个等待操作设有超时。

```python
import socket
from concurrent.futures import ThreadPoolExecutor


def read_to_eof(connection):
    chunks = []
    while True:
        data = connection.recv(4096)
        if not data:
            return b''.join(chunks)
        chunks.append(data)


def serve(listener):
    connection, _ = listener.accept()
    with connection:
        connection.settimeout(3)
        request = read_to_eof(connection)
        connection.sendall(b'ACK:' + request)
        connection.shutdown(socket.SHUT_WR)
        return request


with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
    listener.bind(('127.0.0.1', 0))
    listener.listen(1)
    listener.settimeout(3)
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(serve, listener)
        with socket.create_connection(listener.getsockname(), timeout=3) as client:
            client.sendall(b'hello')
            client.shutdown(socket.SHUT_WR)
            response = read_to_eof(client)
        request = future.result(timeout=4)
        assert request == b'hello' and response == b'ACK:hello'
        print('server_request_after_eof:', request)
        print('client_response_after_shutdown_write:', response)
```

这段代码的运行结果：

```text
server_request_after_eof: b'hello'
client_response_after_shutdown_write: b'ACK:hello'
```

结果表明，客户端结束发送后，仍然从同一个连接收到了响应；服务端读到 EOF 后，也确实继续发送了字节。程序没有抓包，因此这些输出不证明报文被拆成几段，也不说明线上网络故障的表现。

读循环同样不可省略。TCP 不保留应用每次 `sendall` 的消息边界，一个请求可能被多次 `recv` 才读完；响应也可能分多次到达。一次 `recv` 成功返回部分字节，不等于完整消息已经到了。

## 为什么不直接 close

`close()` 处理的是本地套接字资源的释放，应用随后通常无法继续用它接收结果。若协议需要“发完请求后继续接收”，应使用对应的半关闭操作，并继续读响应，最终再释放资源。

关闭的细节还受平台、套接字选项和未读数据影响。不要把 `close`、`shutdown(SHUT_WR)` 和“无条件发送四个固定报文”画成同一件事。RFC 的正常关闭模型也不意味着每个 API、每种异常路径都提供相同表现。

服务端收到 FIN 后可能进入等待本地关闭的状态。Linux 排查里常见的 CLOSE_WAIT，描述的就是接收了对方关闭请求、还在等本地应用处理关闭。它可以出现在仍需返回数据的正常过程里；持续积累时，才应结合应用是否及时结束响应、关闭资源等行为调查，不能只看到名字就认定对方还没断开。

## EOF 是消息边界，必须先得到协议允许

这个示例把 EOF 定义为“一个请求结束”，因此每个连接只传一次请求。若要在同一连接里连续处理多个请求，就需要长度字段、分隔符等其他消息边界，否则第一次半关闭后就无法继续发第二次请求。

HTTP、TLS 和各种框架还拥有自己的消息或关闭协议，不能在它们下面随意插入裸 socket 半关闭，并期待上层仍按原来的方式工作。

`sendall` 成功也只说明发送调用按本地 API 语义完成，不代表服务端已经保存订单、提交事务，或客户端已经理解响应。这里的 `ACK:` 只是示例程序拼接的应用字节，与 TCP 报文里的 ACK 标志不是一回事。

真实协议要分别定义请求何时完整、操作何时完成、响应怎样确认完成。如果断线后结果未知，还需要按业务语义处理查询与重试；不能从一次 EOF 推断“可以安全再做一遍”。

## 出处

- IETF：[RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html)，§3.3.2 状态、§3.6 关闭、§3.6.1 半关闭。
- Python：[socket 文档](https://docs.python.org/3/library/socket.html)，`recv`、`sendall` 与 `shutdown`。
- Linux man-pages：[recv(2)](https://man7.org/linux/man-pages/man2/recv.2.html) 与 [shutdown(2)](https://man7.org/linux/man-pages/man2/shutdown.2.html)。
- 问题起点：[4个实验，彻底搞懂TCP连接的断开](https://cloud.tencent.com/developer/article/1893375)。这里的回环程序为独立构造，没有复现该文的断网、重传或保活实验。
