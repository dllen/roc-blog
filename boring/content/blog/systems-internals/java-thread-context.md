---
title: "回调里的语言设置，究竟在哪一刻生效？"
date: "2026-12-15"
extra:
  update_date: "2026-12-15"
description: "给法语订单创建的回调，稍后为什么会读出德语？用一段只涉及单线程的示例区分捕获变量与查询绑定，再对照线程局部变量的初始化、嵌套恢复和子线程继承，决定哪些内容该随订单保存。"
tldr: "要沿用下单时的语言，就把当时的值存进任务。要随调用者切换语言，就在执行时查绑定。复制一份引用仍可能共享可变内容。"
taxonomies:
  tags: ["Java", "并发编程", "线程上下文"]
keywords: ["ScopedValue","ThreadLocal.remove","InheritableThreadLocal","Java 回调"]
slug: "java-thread-context"
draft: false
---

回调里的语言设置，究竟在哪一刻生效？一张法语订单要生成两份东西。发给客户的收据得一直用法语，客服打开预览时，界面应该跟着客服当前选择的语言走。下单时把两份格式化逻辑都准备好，等客服切到德语后再执行，能得到两种结果吗？

可以，而且全程只要一条线程。把问题归因于线程池换了工作线程，反倒会错过最关键的一行代码。

## 回调记住的是哪一个值

JDK 25 的 `ScopedValue` 可以给一段调用临时指定语言。`LANG` 是查找用的键，`where(LANG, "fr").run(...)` 让括号里的任务和它直接调用的方法都能查到法语。内层可以暂时改用其他语言，退出后外层的设置会回来。

下面把两个格式化动作合在同一个回调里。`receipt` 在创建回调之前读一次。`preview` 每次运行时才查。把代码保存为 `Demo.java`，用 JDK 25 运行 `java Demo.java`。

```java
final ScopedValue<String> LANG = ScopedValue.newInstance();

Runnable prepare() {
    String receipt = LANG.get();
    return () -> IO.println("receipt=" + receipt +
        " preview=" + LANG.orElse("default"));
}

void main() {
    Runnable print = ScopedValue.where(LANG, "fr").call(this::prepare);
    print.run();
    ScopedValue.where(LANG, "de").run(() -> {
        print.run();
        try {
            ScopedValue.where(LANG, "it").run(() -> {
                print.run();
                throw new IllegalStateException();
            });
        } catch (IllegalStateException ex) {
            print.run();
        }
    });
    print.run();
}
```
```text
receipt=fr preview=default
receipt=fr preview=de
receipt=fr preview=it
receipt=fr preview=de
receipt=fr preview=default
```

左边一直是法语。`prepare` 返回时，回调已经记住局部变量 `receipt` 的值。它是个字符串，即使法语绑定已经结束，这份值仍能直接使用。右边保留的是一次查询，执行时没有绑定就用默认值。把查询写在法语环境里，没法把法语环境一起带走。

更能暴露错误的是第二行。单测只覆盖第一行时，有人会想到把默认语言改成法语来补救。现在客服已经选了德语，查询能读到有效的绑定，默认值根本没有机会出场。如果收据也依赖这次查询，客户会收到一份措辞流畅、语言却错了的收据。

第三行到第四行跨过一次异常。意大利语预览中途失败，异常在德语那一层被捕获。捕获代码已经看到了德语。最后一行则说明外层退出后也没有留下德语。

如果临时参数从语言扩展到币种，注意保存新的一组设置。`ScopedValue.where(LANG, "fr")` 返回一个装有绑定关系的对象，JDK 称它为 `Carrier`。在这个对象上调用 `where` 追加币种会得到新对象。用旧对象运行，能带进去的仍只有语言。想让两项都生效，得从新对象调用 `run` 或 `call`。

## 换成 ThreadLocal，谁来恢复外层

`ThreadLocal` 让每条线程在同一个键下各存一个当前值。假设当前线程本来存着德语，内层写入意大利语，又在 `finally` 调用 `remove()`。这时再查询，外层的德语已经找不回来了。写入覆盖了它，删除只能清掉现有条目。

默认语言也会让测试结果看起来很像恢复成功。把初始化函数写成固定返回德语，分别试试下面几种情况。

| 内层退出时的动作 | 下一次读取 | 外层原先用法语时会怎样 |
|---|---|---|
| 调用 `remove()` | 初始化函数再次给出德语 | 法语丢失 |
| 调用 `set(null)` | 读到显式写入的空值 | 法语丢失 |
| 进入前保存已有值，退出时写回 | 回到保存的语言 | 仍是法语 |

最后一种写法有前提，你知道外层已经存了值。若外层可能根本没有条目，保存旧值的那次 `get()` 就可能执行初始化函数。假如初始化还要载入整份语言包，光是为恢复做准备就提前付出了加载成本。允许显式空值时，仅凭读回一个 `null` 也难分清之前是没存过，还是存过空值。

如果调用中的方法只需要读取语言，前面那种限定调用范围的写法可以省掉手动配对。若直接给格式化函数加一个语言参数就足够，调用点会更容易看懂。

## 新建线程和提交任务隔了多久

考虑另一种实现。把语言放在 `InheritableThreadLocal` 中，专门新建一条线程生成收据。创建线程对象时还是法语，等到启动它时已经切回德语。默认启用继承的情况下，子线程拿到的是创建时的法语。用 `childValue` 复制内容，复制动作也发生在创建阶段，由父线程执行。

换成已在运行的工作线程，提交一张新订单就没有这次创建动作了。如果需要提交时的语言，可以把它写进订单参数。若新建的后台线程什么都不该继承，构建线程时可用 `inheritInheritableThreadLocals(false)`，这会一并关闭其他可继承的线程局部变量。

还有个容易漏看的细节。假如 `receipt` 里放的是可编辑的语言偏好清单，回调记住的就是清单引用。父线程后来往清单里添一项，回调仍可能读到这项变化。默认继承也会交出同一个对象。即便改为每条线程各调一次初始化函数，只要函数始终返回同一份清单，彼此仍会影响。

只复制容器也有边界。比如清单的每一项都带一个可改的显示名称，复制列表后往新列表里追加语言，不会给旧列表添行。改掉某一项的显示名称，两份列表却可能一同变样。判断该复制到哪一层，要跟到收据实际读取的那一项。

收据只用得到一个语言代码，保存那个字符串就够了。想验证这个选择，给同一张法语订单连续打开德语和意大利语预览。两次预览应该不同，两次发给客户的收据语言应该相同。

## Java SE 25 参考资料

[ScopedValue 的绑定和恢复](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/ScopedValue.html)、[ScopedValue.Carrier 的调用](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/ScopedValue.Carrier.html)、[ThreadLocal 的初值和删除](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/ThreadLocal.html)、[子线程的初值](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/InheritableThreadLocal.html)、[线程构建时的继承选项](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Thread.Builder.html)。
