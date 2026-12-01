---
title: "Spring 源码阅读：05. AOP 代理机制"
date: 2026-01-14T10:00:00+08:00
description: "Spring AOP 代理源码解析：@EnableAspectJAutoProxy 代理创建、ProxyFactory / JdkDynamicAopProxy / CglibAopProxy 选择。"
taxonomies:
  tags: [Spring, Source Code, AOP, Proxy, CGLIB]
weight: 5
tldr: "Rod Johnson 在《J2EE without EJB》中提出，业务逻辑应该纯粹，不应该包含日志、事务、安全等代码。"
keywords: ["Spring", "源码阅读", "05.", "AOP", "代理机制", "Source Code", "Proxy", "CGLIB"]
---
## 0. 本章定位

Spring 源码阅读：05. AOP 代理机制：本文为源码阅读系列的一部分，假设读者已掌握对应中间件的基本概念与 Java 并发编程。建议在本地搭好环境，跟着章节顺序逐节 Debug，不要一次性读完——Flink / Kafka / HBase 等系统的状态机跨多个类，单纯阅读很难形成肌肉记忆。

## 实战建议

读源码时建议配合官方文档 + 单测用例 + 实际日志三件套：单测展示 happy path，日志展示异常路径，文档提供整体架构。生产环境遇到问题，回到对应章节能节省大量调试时间。

Rod Johnson 在《J2EE without EJB》中提出，业务逻辑应该纯粹，不应该包含日志、事务、安全等代码。AOP (Aspect Oriented Programming) 是实现这一目标的关键。

## 1. 代理工厂 (`ProxyFactory`)

Spring AOP 的核心是代理。Spring 不会修改字节码（除非使用 AspectJ LTW），而是通过运行期生成代理对象来拦截方法调用。
`ProxyFactory` 是生成代理的工厂，由 [Bean 生命周期](/blog/spring/03-bean-lifecycle/) 里的后置处理器调用，并根据情况选择具体的实现。

## 2. JDK 动态代理 vs CGLIB

### 2.1 JDK Dynamic Proxy
*   **条件**: 目标对象实现了至少一个接口。
*   **原理**: 利用 `java.lang.reflect.Proxy` 生成一个实现了相同接口的类。
*   **优点**: JDK 自带，无需第三方库。
*   **缺点**: 只能代理接口方法。

### 2.2 CGLIB (Code Generation Library)
*   **条件**: 目标对象没有实现接口，或者是强制开启 (`proxyTargetClass=true`)。
*   **原理**: 利用 ASM 字节码库，生成目标类的**子类**，并重写父类方法。
*   **优点**: 可以代理具体的类。
*   **缺点**: 不能代理 `final` 类或 `final` 方法（因为无法继承/重写）。

## 3. Spring Boot 的默认选择

在 Spring Boot 2.x 中，默认策略变成了 **CGLIB** (`spring.aop.proxy-target-class=true`)。
为什么？因为 CGLIB 更健壮，避免了因为没有接口而导致的注入失败（Cast Exception）。

## 4. `AopProxy` 接口

```java
public interface AopProxy {
    Object getProxy();
    Object getProxy(ClassLoader classLoader);
}
```
两个实现类：`JdkDynamicAopProxy` 和 `CglibAopProxy`。官方的 [AOP 参考文档](https://docs.spring.io/spring-framework/reference/core/aop.html) 对两者的选择有更细的说明。

---
**Next**: [Spring 源码阅读：06. Pointcut 与 Advisor](../06-pointcut-advisor/)
