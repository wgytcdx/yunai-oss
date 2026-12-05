## 每笔改动落地位置（当前实现）

**1）流式通道开关 + 挂起队列（`7b60f243` + `9bf4716c`）**

- 流式总开关默认开启：[client.ts:112](<01_源码/runtime/src/client.ts#L112>)，`enableStreaming: true`。
- 开关返回前，`connect / send / flush` 进入队列。[查看实现][queue]
  1. 读取队列状态。
  2. 开关返回后继续处理。

[queue]: <01_源码/runtime/src/streamQueue.ts#L1167-L1173> "队列实现"

### 常见组合

**粗体含 *斜体* 和 `code`**、_斜体_、~~删除线~~、转义符号 \*、实体 &amp;、含反引号的代码：``a`b``。

> 先检查配置。
>
> > 配置生效后，再核对上报结果。

- [x] 已检查初始化开关
- [ ] 待补充回归记录

| 检查项 | 输入 | 结果 |
| :--- | :---: | ---: |
| 管道符 | `a\|b` | 通过 |
| 对照 | **启用** | 2 |

~~~javascript
const enabled = switchValue !== 0;
~~~

缩进代码：

    const raw = "<tag>";

---

参考 [Markdown 规范](https://spec.commonmark.org/ "CommonMark")，或直接访问 <https://example.com>。

硬换行在这里结束。\
下一行从这里开始。

![示例图片](https://github.githubassets.com/favicons/favicon.svg "图片展示样例")

一级标题
========

二级标题
------

### 三级标题
#### 四级标题
##### 五级标题
###### 六级标题

[返回常见组合](#常见组合)
