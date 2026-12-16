# Web UI 问题清单（静态 + 本机 Edge 实测）

> 来源：`tools/selftest.sh`（Edge headless 四轮真跑）+ `tools/dom-smoke.mjs`（纯静态检查）+ 人工静态阅读。
> 被检快照：`index.html` sha256 `af9dfbda…`（详见 `docs/SELFTEST-RESULT.md`）。
> **本文件只记录问题与建议，没有改动 `assets/www/**` 的任何文件。**

## 总览

| 级别 | 数量 | 说明 |
|---|---|---|
| P0（白屏/启动即崩） | **0** | 无桥、无 vendor、半残桥三种场景都实测正常启动渲染 |
| P1（核心流程不可用） | **0** | 设置读取、欢迎页、桥初始化链路均通 |
| P2（长期/维护性隐患） | **5** | 见下表 |

运行时零报错：`console.error` 0、`console.warn` 0、未捕获异常 0。

## P2 明细

| 现象 | 定位（文件:行） | 建议修法 | 严重度 |
|---|---|---|---|
| 全部会话历史被 `JSON.stringify` 成**一个字符串**存进单 key `conversations`，既没有总字节上限也没有会话条数上限。BRIDGE.md 规定单值上限 8MB，超限时原生侧返回 `ok:false`，前端只是 `lastWriteOk=false` + `console.error`，**用户看不到任何提示，历史就这么丢在内存里**（下次启动读回旧数据） | `js/store.js:74-110`（`flushNow()`；`:76` 全量 `JSON.stringify`、`:104` `storePut`）；key 来自 `js/core.js:15`；契约 `docs/BRIDGE.md:24` | 写盘前用 `payload.length` 估算字节数，超过软阈值（建议 6MB 即留余量）就按"最旧会话优先"裁剪并 `DS.toast` 提示"历史过长已精简"；同时把 `store:persisted` 的 `ok:false` 接到 toast（目前无人监听该事件） | P2（会造成历史丢失，建议按 **P1** 排期） |
| `#topbar`、`#composer`、`#settingsBody` 三个 id 完全没有被 JS 引用（dom-smoke 唯一 WARN） | `index.html:55`、`index.html:113`、`index.html:188` | 若确认只是 CSS/布局锚点，加一行注释标注"仅 CSS 使用"即可；`#settingsBody` 情况特殊（见下一行），不要误以为它是动态容器 | P2 |
| `window.__DS_EVENT_QUEUE__` 是**无界数组**：原生事件在 `DS.bridge` 就绪前全部 push 进去，就绪后一次性 drain。若原生侧在极端时序下持续灌事件，队列无上限 | `index.html:21`（初始化）、`index.html:33`（push）、`js/bridge.js:90-91`（drain） | push 前加 `if (q.length < 200)` 之类的上限判断（超出直接丢并计一次计数），或保留最近 N 条 | P2 |
| 设置面板**内容全部静态写在 `index.html`**（100+ 行），`js/settings.js` 只按 id 接线，`#settingsBody` 从未被写入。将来若要改成动态渲染，很容易出现"静态节点没清空 + 动态节点又插一遍"的双源问题 | `index.html:188`（容器）～`:250`（静态内容）；`js/settings.js:148`（只取 `#settingsSheet`） | 在 `settings.js` 顶部注释里写明"设置 UI 为静态标记，动态化时须先清空 `#settingsBody`"；或干脆把静态块抽成 `<template>` 由 JS 注入，单一来源 | P2（维护性） |
| `vendor/*.min.js` 缺失时的降级路径**没有自动化覆盖**。虽然本轮手工实测（删掉 3 个 vendor script）仍然正常启动、零报错，但下次谁改了 `app.js` 的降级判断，没有测试会报警 | `index.html`（vendor 三个 `<script>`）+ `app.js` 的降级分支；工具在 `tools/selftest.sh` | 把本轮的"无 vendor"实验固化进 `selftest.sh` 作为 run E（副本删 vendor 标签 → 断言 `#boot.hidden` 且 `errCount=0`），一行 `SELFTEST_RUN_E=1` 开关即可 | P2 |

## 已验证没问题的点（免得重复怀疑）

- **无 `window.AndroidBridge` 也能渲染**：`bridge.available()=false`、`__DS_READY__=true`、欢迎页可见、零报错。
  （`js/bridge.js` 的 `rawBridge()` 缺桥时返回 `null`，`call()` 全程不抛。）
- **`file://` 下 localStorage 限制无影响**：实测能读写，且代码根本没用 `localStorage`（0 命中），
  持久化只走 `storeGet/storePut`；详见 `docs/SELFTEST-RESULT.md` 第三节。
- **桥方法名与契约一致**：20 个方法名 100% 命中 `docs/BRIDGE.md` 清单，且 20 个方法都有 JS 调用点、无遗漏。
- **分层干净**：除 `js/bridge.js` 外没有任何文件直接摸 `window.AndroidBridge`；无 `console.log` 残留、
  无 `alert(`、无 `TODO/FIXME`。
- **`storeGet` 的 key 合法**：`'conversations'` 符合 `[A-Za-z0-9_.-]{1,64}`。
- **启动遮罩兜底**：`index.html` 里 6s 兜底把 `#boot` 切到失败态；本轮实测 1.2–1.9s 就绪，兜底未触发。

## 未覆盖的部分（留给接设备之后）

- 真实桥（Kotlin 侧）未参与验证：本轮只有 mock 桥与半残桥。`sendChat` 的 SSE 事件流（`start/reasoning/delta/done/error`）、
  `abortChat` 的真实中断行为、`testConnection` 的真实网络错误文案，都必须在真机上过一遍。
- 长会话压力（几千条消息）下的重绘节流与 8MB 存储上限未压测，见 P2 第 1 条。
