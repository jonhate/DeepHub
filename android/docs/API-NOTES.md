# api.deepseek.com 对接说明（实测 + 文档交叉核对）

> 产出者：api-probe agent
> 实测时间：2026-11-24（本机时钟，HTTP `Date: Tue, 24 Nov 2026 08:35:2x GMT`，与 api.deepseek.com 服务器一致）
> 实测环境：Windows，`curl 8.21.0 (Windows) libcurl/8.21.0 Schannel`（**该构建不含 nghttp2，无法测 HTTP/2**）
> 未使用任何真实 API Key。全部"实测"结论只用无 key 或假 key `sk-00000000000000000000000000000000`。
>
> **来源标注约定**：每条结论后标注
> - `[实测]` = 本次 curl 真实抓到的状态码/响应头/响应体，原文照录；
> - `[文档]` = 来自 api-docs.deepseek.com 的正文（含其 OpenAPI 导出的 Markdown 源），已注明 URL；
> - `[推断]` = 我基于前两者的推理，**没有**直接观测证据，落地前需用真实 key 复核。
>
> 凡是没抓到的东西一律不写"实测"，也不编造响应体。

---

## 0. 结论速览（TL;DR）

| 项 | 结论 | 来源 |
|---|---|---|
| 无 key 访问 | `401` + JSON 错误体（**不是**空体、不是 HTML、不是 SSE） | [实测] |
| 假 key 访问 | `401` + JSON，message 里带打码后的 key 尾部和 `request_id` | [实测] |
| `stream:true` 但鉴权失败 | 仍是 `Content-Type: application/json` 的**单条 JSON**，不是 SSE 流 | [实测] |
| `/v1` 前缀 | **无法实测判定**（鉴权在路由之前，所有路径都返 401/200），文档只给 `https://api.deepseek.com` + `POST /chat/completions` | [实测] 不可判定 / [文档] |
| 错误体统一信封 | `{"error":{"message","type","param","code"}}` | [实测] |
| 鉴权失败时 `code` 字段 | 是 `"invalid_request_error"`（**不是** `authentication_error`），别用 body 的 code 做判定 | [实测] |
| CORS | 网关**反射任意 Origin** 且 `allow-credentials: true`，预检 200 | [实测] |
| **模型名** | 文档枚举只有 `deepseek-flash` / `deepseek-v4-pro`，**全文不见 `deepseek-chat` / `deepseek-reasoner`**；`/zh-cn/guides/reasoning_model` 已 404 | [文档] ⚠️ 与 BRIDGE.md 冲突，见 §5 |
| usage 出现位置 | **没有独立 usage-only chunk**，统计量挂在最后一帧（该帧 `choices` 长度为 1、无新内容、`finish_reason` 非 null） | [文档] ⚠️ 与 OpenAI 习惯不同，见 §6.4 |
| SSE 结束标记 | `data: [DONE]`，每帧 `data: ` 前缀 + `\n\n` 结尾 | [文档] |

---

## 1. 实测记录（原始证据）

### 1.1 任务点 1：`GET /models` 无 key

```bash
curl -i https://api.deepseek.com/models
```

```
HTTP/1.1 401 Authorization Required
Server: openresty
Content-Type: application/json
vary: accept-encoding,origin, access-control-request-method, access-control-request-headers
access-control-allow-credentials: true
x-ds-trace-id: d6c0e2b1b8286f7e1c56070bac8bb361
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Content-Length: 180
Connection: keep-alive
Date: Tue, 24 Nov 2026 08:35:24 GMT
EO-LOG-UUID: 8081250793021328296
EO-Cache-Status: MISS
```

```json
{"error":{"message":"Authentication Fails (governor) (request_id: 6ab344d2-fb57-48ad-bc9f-8d9f7ef91e04)","type":"authentication_error","param":null,"code":"invalid_request_error"}}
```

要点 `[实测]`：
- 状态码 **401**，`Content-Type: application/json`，`Content-Length: 180`（gzip 关闭时的定长小包）。
- 错误信封是 `{"error":{message,type,param,code}}` 四字段固定结构，`param` 恒为 `null`（本例）。
- `message` 尾部**内嵌** `(request_id: <uuid>)` —— 这个 id 也在响应头 `x-ds-trace-id` 里，但**两者不是同一个**（`x-ds-trace-id` 是网关 trace，message 里的是请求级 id）。排查客诉两边都要抓。
- 无 key 时文案是 `Authentication Fails (governor)`。
- 网关为 **openresty**，附带 `EO-LOG-UUID` / `EO-Cache-Status` 两个自定义头（"EO" 前缀，边缘节点标识）。

### 1.2 任务点 2：假 key 再打

```bash
curl -i -H "Authorization: Bearer sk-00000000000000000000000000000000" https://api.deepseek.com/models
```

```
HTTP/1.1 401 Authorization Required
...（响应头同上，Content-Length: 204，x-ds-trace-id: 68d8471068c259ea5d6bd475a0d873ab）
```

```json
{"error":{"message":"Authentication Fails, Your api key: ****0000 is invalid (request_id: 770a2c28-274e-48c6-a95e-7056c2a70c4f)","type":"authentication_error","param":null,"code":"invalid_request_error"}}
```

要点 `[实测]`：结构与 1.1 完全一致，只有 `message` 不同 —— 带上**打码后的 key 尾部**（`****0000`，即原 key 末 4 位），`Content-Length` 从 180 变 204。

**鉴权失败文案矩阵**（同一端点，只改 header，全部 401）`[实测]`：

| 发送的 header | `message` | Content-Length |
|---|---|---|
| 不带 `Authorization` | `Authentication Fails (governor)` | 180 |
| `Authorization: Bearer sk-00000000000000000000000000000000` | `Authentication Fails, Your api key: ****0000 is invalid` | 204 |
| `Authorization: Bearer`（空 token） | `Authentication Fails (auth header format should be Bearer sk-...)` | 214 |
| `Authorization: Basic Zm9vOmJhcg==` | `Authentication Fails (auth header format should be Bearer sk-...)` | 214 |
| `Authorization: Bearer abc` | `Authentication Fails, Your api key: abc is invalid` | 199 |
| `Authorization: Bearer sk-12` | `Authentication Fails, Your api key: ****k-12 is invalid` | 204 |

→ **两类**可区分的失败原因：**缺头/头格式错**（`(governor)`、`(auth header format should be Bearer sk-...)`）vs **key 格式对但无效**（`Your api key: xxx is invalid`）。注意短 key（`abc`）**不打码**，直接回显；`sk-12` 这种才打码成 `****k-12`（保留末 4 字符，说明打码是按"末尾 4 字符"保留）。`[实测]`

> ⚠️ 安全含义：`message` 会回显 key 片段。Kotlin 侧记录错误日志时**不要**原样把 `message` 打进日志或回传 Web 层（BRIDGE.md 只要求中文可读文案，见 §8.4）。

### 1.3 任务点 3：`/v1/chat/completions` vs `/chat/completions`

实测三组，两路径**响应完全一致**（都是 401 / 同一个 message 模板，只有 request_id 不同）`[实测]`：

```bash
curl -i -X POST https://api.deepseek.com/v1/chat/completions \
  -H "Authorization: Bearer sk-0000…" -H "Content-Type: application/json" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}],"stream":false}'
# -> HTTP/1.1 401, Content-Length: 204
curl -i -X POST https://api.deepseek.com/chat/completions   # 同上 payload
# -> HTTP/1.1 401, Content-Length: 204
```

**但这个"一致"不能证明两个路由都存在**。我做了路由判别实验，结论是**测不出来**：

| 探测 | 结果 | 说明 |
|---|---|---|
| `POST /zzz-no-such-endpoint` + 假 key | `401` | 不存在的路径也返 401，说明**鉴权先于路由** |
| `POST /zzz-no-such-endpoint` 无 key | `401` | 同上 |
| `GET /v1` 无 key | `401` | 连目录都不给 |
| `OPTIONS` × {`/chat/completions`, `/v1/chat/completions`, `/models`, `/v1/models`, `/zzz-nope`, `/v1/zzz-nope`, `/beta/chat/completions`} | **全部 `200`** | 预检被网关统一吃掉，**零判别力** |

所以：

- `/v1` 前缀兼容性：**`[实测]` 不可判定**（受限于无真实 key；鉴权/网关在路由层之前拦截，任何路径都无法区分存在与否）。
- `[文档]` 官方 OpenAPI 的 `servers` 只写了 `https://api.deepseek.com`，端点是 `POST /chat/completions`（`/api/create-chat-completion.md`）。文档全站没有出现 `/v1`。
- `[推断]` DeepSeek 长期以"OpenAI 兼容"自我描述（`/zh-cn/` 首页原文："使用与 OpenAI/Anthropic 兼容的 API 格式"），历史上 `/v1` 是可用的别名。**建议实现上把 `/v1` 当可选前缀，不要当契约**：Kotlin 里按"baseUrl 去尾斜杠 + 固定 `/chat/completions`"拼 URL（见 §7.1），这样既符合文档，又与 OpenAI SDK 的 `base_url` 语义一致（OpenAI SDK 会自己拼 `/chat/completions`，官方示例也把 base_url 写成不带 `/v1` 的 `https://api.deepseek.com`）。

### 1.4 任务点 4：`stream:true` + 假 key → 是不是 SSE？

```bash
curl -i -X POST https://api.deepseek.com/v1/chat/completions \
  -H "Authorization: Bearer sk-00000000000000000000000000000000" \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}],"stream":true,"stream_options":{"include_usage":true}}'
```

```
HTTP/1.1 401 Authorization Required
Content-Type: application/json
Content-Length: 204
...
{"error":{"message":"Authentication Fails, Your api key: ****0000 is invalid (request_id: 1c302fbb-4a4a-4955-9b20-398e1ef2d4c9)","type":"authentication_error","param":null,"code":"invalid_request_error"}}
```

**结论 `[实测]`：即使 body 里 `stream:true`、即使显式发了 `Accept: text/event-stream`，鉴权失败时返回的仍是 `application/json` 的单条定长 JSON，不是 SSE。** 这是实现 SSE 解析器时最关键的一条：

> Kotlin 的 SSE 读取逻辑**必须先看状态码**。只有 `2xx` 才进增量解析；非 2xx 一律按整包 JSON 读 `error.message`。否则会在 `401` 上把一条普通 JSON 当 SSE 帧丢弃，最终表现为"没有任何输出也没有报错"。

### 1.5 CORS 实测（对"Web 层能否直连"有参考价值）

```bash
curl -D - -o /dev/null -H "Origin: https://example.test" https://api.deepseek.com/models
# access-control-allow-origin: https://example.test
# access-control-allow-credentials: true

curl -i -X OPTIONS https://api.deepseek.com/v1/chat/completions \
  -H "Origin: https://example.test" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: authorization,content-type"
# HTTP/1.1 200 OK
# access-control-allow-origin: https://example.test
# access-control-allow-credentials: true
# access-control-allow-methods: POST
# access-control-allow-headers: authorization,content-type
# allow: POST
```

`[实测]`：网关**反射请求里的 Origin**（不是 `*`），并带 `allow-credentials: true`，预检通过并回显 `authorization,content-type`。

`[推断]` 技术上 Web 层直连 CORS 是放行的。**但仍然必须走 Kotlin bridge**（BRIDGE.md 是权威契约）：(a) file:// 页面里放 API Key 等于把密钥明文吐给 Web 层与任何注入脚本；(b) `file://` origin 与 Android WebView 的 mixedcontent/cookie 策略不可控；(c) 本实测只是 V4 期网关行为，随时可能收紧。**本条不作为偏离 BRIDGE.md 的理由，仅登记为事实。**

### 1.6 传输层观测

| 观测 | 结果 | 来源 |
|---|---|---|
| `http://api.deepseek.com/models` | `302` → `https://api.deepseek.com/models` | [实测] |
| TLS 校验 | `ssl_verify_result: 0`（Schannel 校验证书成功） | [实测] |
| HTTP/2 | 本机 curl 无 http2 支持（`option --http2: the installed libcurl version does not support this`），**服务端是否支持 h2 未判定** | [实测] 不可判定 |
| HTTP/1.1 + keep-alive | 是 | [实测] |
| `Accept-Encoding: gzip` | 回 `content-encoding: gzip` | [实测] |
| 连通延迟（连打 3 次 `/models`，全 401） | connect ≈ 0.032 s，TLS 握手 0.067–0.106 s，TTFB 0.166–0.194 s，total 0.166–0.194 s | [实测] |

`[推断]` 注意上表 TTFB 是"401 立即返回"的耗时，**不能**当首 token 延迟；真实首 token（thinking 模型尤其）会显著更长，见 §7.6 超时取值。

---

## 2. 文档契约：端点与鉴权

来源：`https://api-docs.deepseek.com/api/create-chat-completion.md`（Docusaurus 每个页面都有 `.md` 源，正文即 OpenAPI 导出，**非常适合机读**；本文件 `[文档]` 结论均引自这些 `.md`）。

### 2.1 端点

```http
POST /chat/completions
operationId: createChatCompletion
Servers: https://api.deepseek.com
```

其它相关端点 `[文档]`：

| 端点 | 方法 | 用途 | 来源 |
|---|---|---|---|
| `/chat/completions` | POST | 对话（本 App 唯一要用） | `api/create-chat-completion.md` |
| `/models` | GET | 列模型（含上下文/输出上限/能力） | `api/list-models.md` |
| `/user/balance` | GET | 查余额 | `api/get-user-balance.md` |
| `/anthropic` | — | Anthropic 格式 base_url（`https://api.deepseek.com/anthropic`） | `zh-cn/index.md` |

### 2.2 base_url

`[文档]`（`zh-cn/index.md`）：

| PARAM | VALUE |
|---|---|
| base_url (OpenAI) | `https://api.deepseek.com` |
| base_url (Anthropic) | `https://api.deepseek.com/anthropic` |
| model | `deepseek-flash`（另有 `deepseek-v4-pro`） |

### 2.3 鉴权

`[文档]`：`bearerAuth`，`type: http`，`scheme: bearer` →

```
Authorization: Bearer <API_KEY>
```

---

## 3. 文档契约：请求头

`[文档]` 官方 curl 样例里出现的头只有两个：

```http
Authorization: Bearer ${DEEPSEEK_API_KEY}
Content-Type: application/json
```

逐项结论：

| 头 | 必需性 | 来源 |
|---|---|---|
| `Authorization: Bearer <key>` | **必需**（缺失即 401 (governor)） | [实测] + [文档] |
| `Content-Type: application/json` | 必需（POST 有体）；文档样例固定带 | [文档] |
| `Accept: text/event-stream` | 文档未要求；实测鉴权失败时带不带都一样回 JSON | [文档]/[实测] |
| `Accept-Encoding: gzip` | 非必需；OkHttp 默认自动加并自动解压 | [实测] 网关支持 gzip |
| 其它（`X-*`、`User-Agent`） | 文档未要求 | [文档] |
| **`openai-*` / `anthropic-*` 版本头** | 文档未要求 | [文档] |

`[推断]` 流式请求建议仍显式发 `Accept: text/event-stream`：不影响行为，但能避免中间代理把流缓冲成整包（本 App 直连，风险低，成本几乎为零）。

---

## 4. 文档契约：请求参数（`CreateChatCompletionRequest`）

`required: ["model","messages"]`。以下逐项照录 `chat.md` 原文要点，`[文档]`。

| 参数 | 类型/范围 | 默认 | 说明（原文要点） |
|---|---|---|---|
| `model` | string，**enum: `["deepseek-flash","deepseek-v4-pro"]`** | — | "Use `deepseek-flash` or `deepseek-v4-pro`." |
| `messages` | array，minItems 1 | — | oneOf：system / user / assistant / tool / latest_reminder |
| `thinking` | object，nullable，required `["type"]` | null | `{"type":"enabled"\|"disabled"}`。**省略或 null 时跟随 `reasoning_effort`；两者都省略则思考默认开启**。提供时 `type` 必填且**优先于** `reasoning_effort` |
| `reasoning_effort` | enum `["none","low","high","max"]` | `high` | `none` 关闭思考；`low/high/max` 开启。兼容别名：`minimal`→`low`，`medium`/`xhigh`→`high` |
| `max_tokens` | integer，1..393216（384K），nullable | 非思考 8K；思考 64K（`reasoning_effort=max` 时 128K） | 输入+输出总长受上下文长度限制 |
| `temperature` | number，0..2，nullable | `1` | **思考模式下无效果** |
| `top_p` | number，0<v≤1，nullable | 见右 | `deepseek-flash`：思考模式默认 1.0，**取值 <0.95 按 0.95 处理**；非思考模式**固定 1.0，传值被忽略**。`deepseek-v4-pro`：思考模式忽略传入值（开工具调用固定 0.95，否则 1.0）；非思考模式生效 |
| `stream` | boolean，nullable | `false` | 开了就发 SSE，以 `data: [DONE]` 结束 |
| `stream_options` | object，nullable | null | 见下。**必须与 `stream:true` 同用，否则 API 返 `400`** |
| `response_format` | object，nullable，required `["type"]` | null | `{"type":"text"}` 或 `{"type":"json_object"}`。JSON 模式下**必须自己用 system/user 提示模型输出 JSON**；若识别不出 JSON，API 会用空格 `U+0020` 替换非 JSON 内容（可能出现"内容全是空格但 `finish_reason=stop`"） |
| `stop` | string \| array(1..16)，每项 ≤512 bytes | null | 最多 16 个停止序列 |
| `tools` | array，nullable | null | oneOf：`ChatCompletionTool`（function）/ `deepseek_web_search` / `deepseek_read_url`；**工具名必须唯一** |
| `tool_choice` | enum/object | — | `required`/命名 tool 在**思考模式不支持，会返 `400`**；启用 web tools 时 `required` 视为 `auto` |
| `safety_check` | object，required `["level"]`，enum `["low","high"]` | `low` | DeepSeek 扩展，`high` 开启基础风控（审核输入与输出） |
| `title` | object，required `["enabled"]` | — | DeepSeek 扩展，`{"enabled":true}` 让响应带一个短标题 |
| `logprobs` | boolean | `false` | |
| `top_logprobs` | integer 0..20，需 `logprobs=true` | null | |
| `user_id` | string，≤512 bytes UTF-8 | — | 用于内容安全/KVCache/调度隔离；**不要放隐私** |
| `frequency_penalty` | — | — | **已废弃（deprecated），传了也不生效** |
| `presence_penalty` | — | — | **已废弃（deprecated），传了也不生效** |

### 4.1 `stream_options`

`[文档]` 原文关键（`schema-chat-completion-stream-options`）：

- `include_usage: boolean`
  - `true`：**流里每一帧都带 `usage` 字段**，除最后一帧外值均为 `null`；
  - 省略或 `false`：除最后一帧外，`usage` 字段**不存在**；
  - **两种情况都一样：`data: [DONE]` 前的最后一帧携带整次请求的用量统计。**
  - ⚠️ 原文明确："**no separate usage-only chunk is emitted**：统计量骑在最后一个内容块上，该块 `choices` 数组长度恒为 1，不携带新内容，`finish_reason` 非空。"

---

## 5. 文档契约：模型与容量

`[文档]`（`zh-cn/quick_start/pricing.md` + `api/list-models.md`）

| 项 | `deepseek-flash` | `deepseek-v4-pro` |
|---|---|---|
| 模型版本 | DeepSeek-V4.1-Flash-1017 | DeepSeek-V4-Pro-0813 |
| 思考模式 | 支持非思考与思考模式（**默认开思考**） | 同左 |
| **上下文长度** | **1M**（`context_window: 1048576`） | **1M**（`1048576`） |
| **最大输出** | **384K**（`max_output_tokens: 393216`） | **384K**（`393216`） |
| JSON Output | 支持 | 支持 |
| Tool Calls | 支持 | 支持 |
| 图像理解（输入） | 支持（`input_modalities:["text","image"]`） | **不支持**（`["text"]`） |
| effort 档位 | `["low","high","max"]`，默认 `high` | 同左 |
| 并发限制 | 2500 | 500 |
| 旧模型名 | `deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` 仍可调用，但模型已下线，由 V4.1-Flash-1017 提供服务并按 Flash 价格计费 | — |

### ⚠️ 与 BRIDGE.md 的硬冲突（P0，需 lead 裁定）

- `docs/BRIDGE.md` 写的模型是 **`deepseek-chat`（V3.2 非思考）、`deepseek-reasoner`（R1/思考模式）**。
- 今天抓到的官方文档里，`model` 的 **enum 只有 `["deepseek-flash","deepseek-v4-pro"]`**，全站检索**没有** `deepseek-chat` / `deepseek-reasoner` 字样；`/zh-cn/guides/reasoning_model` 返回 **404**（`[实测]`），已被 `/zh-cn/guides/thinking_mode` 取代；"思考模式"也不再靠换模型名实现，而是靠 `thinking` / `reasoning_effort` 参数。
- `[实测]` 无法验证 `deepseek-chat`/`deepseek-reasoner` 现在是否还能调（需要真实 key；鉴权层挡在最前面）。
- `[推断]` 两种可能，**都不能凭现有证据排除**：(a) 旧模型名仍作为兼容别名可用（厂商通常保留一段时间）；(b) 已下线，传旧名会得到 `400/422`（模型不存在）。
- **本文件不改 BRIDGE.md（不属于我的写入范围，且它是权威契约）。** 落地建议见 §7.5：实现里做模型名回退，把"用哪个名字"变成运行时可探测的事实，而不是硬编码的信仰。

---

## 6. 文档契约：响应

### 6.1 非流式响应体

`[文档]`（`chat.md` 的 200 No streaming 示例，原文照录）：

```json
{
  "id": "88beaa90-17fd-45fc-939c-2ef75e2d913c",
  "object": "chat.completion",
  "created": 1793084842,
  "model": "deepseek-flash",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "Hello! 👋 How can I help you today?"
      },
      "logprobs": null,
      "finish_reason": "stop"
    }
  ],
  "usage": {
    "prompt_tokens": 7,
    "completion_tokens": 11,
    "total_tokens": 18,
    "prompt_tokens_details": { "cached_tokens": 0 },
    "prompt_cache_hit_tokens": 0,
    "prompt_cache_miss_tokens": 7
  },
  "system_fingerprint": "e72d3c7f663d3e1383b00b3884cb4501"
}
```

`choices[].message` 的字段（`schema-chat-completion-response-message`，required `["role","content"]`）：
`content`(nullable) / `reasoning_content`(nullable，**仅思考模式**) / `tool_calls` / `role`(`"assistant"`) / `annotations` / `server_tool_calls` / `title` / `refusal`。

`finish_reason` 的 **enum（6 个）** `[文档]`：
`stop`｜`length`｜`content_filter`｜`tool_calls`｜**`insufficient_system_resource`**（推理系统资源不足导致中断）｜**`aborted`**（生成被中断）。

> 注意：BRIDGE.md 的 `done` 事件只举了 `finishReason:"stop"` 一例。实现里要能透传全部 6 个值，并单独处理 `insufficient_system_resource`（属可重试的服务端问题）与 `length`（被 max_tokens 截断）。

### 6.2 SSE 帧格式

`[文档]`（`chat.md` 的 200 Streaming 示例，原文照录首尾帧）：

```
data: {"id":"071f229d-daa0-4557-a580-106a22e8df73","object":"chat.completion.chunk","created":1793084907,"model":"deepseek-flash","system_fingerprint":"e72d3c7f663d3e1383b00b3884cb4501","choices":[{"index":0,"delta":{"role":"assistant","content":""},"logprobs":null,"finish_reason":null}],"usage":null}

data: {"id":"071f229d-daa0-4557-a580-106a22e8df73","object":"chat.completion.chunk","created":1793084907,"model":"deepseek-flash","system_fingerprint":"e72d3c7f663d3e1383b00b3884cb4501","choices":[{"index":0,"delta":{"content":"Hello"},"logprobs":null,"finish_reason":null}],"usage":null}

...（中间若干帧，delta 为 {"content":"!"}、{"content":" 👋"} …）...

data: {"id":"071f229d-daa0-4557-a580-106a22e8df73","object":"chat.completion.chunk","created":1793084907,"model":"deepseek-flash","system_fingerprint":"e72d3c7f663d3e1383b00b3884cb4501","choices":[{"index":0,"delta":{"content":""},"logprobs":null,"finish_reason":"stop"}],"usage":{"prompt_tokens":7,"completion_tokens":11,"total_tokens":18,"prompt_tokens_details":{"cached_tokens":0},"prompt_cache_hit_tokens":0,"prompt_cache_miss_tokens":7}}

data: [DONE]
```

帧格式要点 `[文档]`：
- 每帧一行 `data: ` + 一个完整 JSON 对象；帧之间空行分隔（即每个 JSON 以 `\n\n` 结束）。
- `object` 恒为 `"chat.completion.chunk"`；**同一流里所有 chunk 的 `id` 相同**。
- 第一帧的 `delta` 是 `{"role":"assistant","content":""}`（空内容，用于宣告角色）——**不要把空串当结束信号**。
- 末帧 `delta.content` 是空串、`finish_reason` 为 `"stop"`（或其它非 null 值），**同一帧带 `usage`**。
- 结束标记是 `data: [DONE]`（**`[DONE]` 不是 JSON，解析前必须先判等**）。
- `choices[].server_tool_event`：web tools 的进度事件，一帧最多一个（本 App 不用 web tools 可忽略）。
- `delta` 可能出现的额外字段：`tool_calls`、`annotations`、`server_tool_calls`、`title`、`refusal`（多为"最后一帧一次性发"）。
- `[推断]` 文档示例里 `include_usage` 似为 true（每帧都有 `usage:null`）。若我们不设或设 false，中间帧**根本没有 `usage` 键**——解析器必须容忍"字段缺失"，不能靠 `usage != null` 判断帧类型。

### 6.3 `delta` 结构（`ChatCompletionStreamResponseDelta`）

`[文档]` 全部字段可选（无 required）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `content` | string\|null | 正文增量 |
| **`reasoning_content`** | string\|null | **仅思考模式**："The reasoning contents of the assistant message, before the final answer." |
| `role` | string，enum `["assistant"]` | 通常只在首帧 |
| `tool_calls` | array | 每个工具调用首帧带 `id`/`type`/`function`，后续帧只带 `function.arguments` 片段 |
| `annotations` / `server_tool_calls` / `title` / `refusal` | — | web tools / 标题 / 内容安全相关，末帧一次性发 |

→ **`reasoning_content` 与 `content` 同级、同为增量字符串，可能交替出现**。这正是 BRIDGE.md §2 里 `reasoning` 事件与 `delta` 事件两个通道的来源：`delta.reasoning_content` → `{"type":"reasoning"}`，`delta.content` → `{"type":"delta"}`。两者都是**累加增量**，不要误当全文。

### 6.4 `usage` 结构（`CompletionUsage`）

`[文档]` required = `["prompt_tokens","prompt_tokens_details","prompt_cache_hit_tokens","prompt_cache_miss_tokens","completion_tokens","total_tokens"]`

| 字段 | 类型 | 说明 |
|---|---|---|
| `prompt_tokens` | integer | = `prompt_cache_hit_tokens` + `prompt_cache_miss_tokens` |
| `completion_tokens` | integer | 生成长度 |
| `total_tokens` | integer | 两者之和 |
| **`prompt_cache_hit_tokens`** | integer | **命中上下文缓存的输入 token 数** |
| **`prompt_cache_miss_tokens`** | integer | **未命中的输入 token 数** |
| `prompt_tokens_details.cached_tokens` | integer(可选) | 与 `prompt_cache_hit_tokens` **同值**（OpenAI 兼容别名） |
| `completion_tokens_details.reasoning_tokens` | integer(可选) | 思考消耗的 token |
| `completion_tokens_details.safety_tokens` | integer(可选) | DeepSeek 扩展，仅 `safety_check=high` 时出现，**已含在 `completion_tokens` 里** |
| `server_tool_use.{tool_search,tool_fetch,tool_image_search}` | integer(可选) | web tools 统计，全 0 时省略 |

→ 映射到 BRIDGE.md 的 `usage`：`promptTokens←prompt_tokens`，`completionTokens←completion_tokens`，`totalTokens←total_tokens`，**`cachedTokens←prompt_cache_hit_tokens`**（`prompt_tokens_details.cached_tokens` 是同一数字，可作回退）。

上下文缓存语义 `[文档]`（`zh-cn/guides/kv_cache.md`）：对所有用户默认开启、无需改代码；命中前提是前缀**完整匹配一个"缓存前缀单元"**；每一轮请求的"用户输入结束位置"和"模型输出结束位置"各产生一个缓存前缀单元，因此**多轮对话把历史原样追加**就能命中。→ 对 App 的直接含义：多轮对话**不要重排/裁剪历史**，否则缓存命中率归零（`cachedTokens` 会掉到 0）。

### 6.5 `reasoning_content` 的回传规则（极易踩坑）

`[文档]`（`zh-cn/guides/thinking_mode.md` 原文）：

- 思考模式下思维链通过 `reasoning_content` 返回，与 `content` 同级。
- **是否需要在后续轮次回传，取决于请求是否带 `tools`：**
  - **带 `tools`**：历史轮的 `reasoning_content` **必须**全部回传，并会被拼进上下文；**没正确回传时 API 返回 `400` 报错**。
  - **不带 `tools`**：无需回传；即使传了也会被忽略、不拼进上下文。
- 思考模式**不支持** `temperature`、`presence_penalty`、`frequency_penalty`（传了不报错但不生效）。

→ 本 App 不发 `tools`，所以：**可以把 `reasoning_content` 存在本地用于展示/复制，但请求历史里不必回传**；`AssistantMessage.reasoning_content` 字段存在（`chat.md` 的 request assistant message schema 里有），传了也无害。

---

## 7. 错误码、限流、402

### 7.1 错误码表

`[文档]`（`zh-cn/quick_start/error_codes.md` 全表照录）：

| 错误码 | 描述（原文） | 原因 / 解决 |
|---|---|---|
| **400 - 格式错误** | 请求体格式错误 | 按错误信息提示改请求体 |
| **401 - 认证失败** | API key 错误，认证失败 | 检查 API key |
| **402 - 余额不足** | 账号余额不足 | 确认余额并充值 |
| **408 - 请求超时** | 上传文件过慢（如 OCR/ASR） | 检查网络后重试 |
| **413 - 请求体过大** | 上传文件过大（OCR/ASR） | 减小文件 |
| **422 - 参数错误** | 请求体参数错误 | 按提示改参数 |
| **429 - 请求速率达到上限** | 请求速率或并发达上限 | 合理规划请求速率 |
| **500 - 服务器故障** | 服务器内部故障 | 等待后重试；持续则联系 |
| **503 - 服务器繁忙** | 服务器负载过高 | 稍后重试 |
| **504 - 网关超时** | 请求未在时限内完成（OCR/文档上传） | 稍后重试或减小文件 |

> 注意文档表里**有 408 / 413 / 504，没有 403 / 404**。任务书里列的 500/503 在其中；额外这两个（408/504）主要针对文件类接口。

### 7.2 401 的真实响应体

见 §1.1/§1.2 —— `[实测]`，两种 `message`。**关键坑：`error.code` 是 `"invalid_request_error"` 而不是 `authentication_error`**，`error.type` 才是 `"authentication_error"`。所以 Kotlin 里判错误类型**必须用 HTTP 状态码**，不要用 body 的 `code`。

### 7.3 402 与其它状态码的响应体

- `[实测]` **未能观测** 402 / 400 / 422 / 429 / 5xx 的响应体（需要真实 key 才能过鉴权层）。
- `[文档]` 错误码表只给了"错误码 + 原因 + 解决"，**没有给任何 4xx/5xx 的响应体示例**；`chat.md` 的 OpenAPI 导出里也**没有** `ErrorResponse` 组件的 4xx/5xx 示例（只有 200 的两种）。
- `[推断]`（**明确标为推断，不当事实用**）错误体沿用 §1.1 实测到的信封形状：`{"error":{"message":string,"type":string,"param":null|string,"code":string}}`，`message` 尾部带 `(request_id: <uuid>)`。402 大概率是 `type` 类似 `"insufficient_quota"`/`"billing_error"` 一类 + 中文/英文余额提示，但**具体文案我没有任何证据，不编造**。
- → **实现策略**：错误处理**只依赖 HTTP 状态码 + 是否存在 `error.message`**，`message` 仅作"原样透传给人看"的兜底，不做字符串匹配。这样 402 的未知文案不会打崩逻辑。

### 7.4 限流

`[文档]`（`zh-cn/quick_start/rate_limit.md`）：

- 限的是**并发**，不是 QPS：一个请求从发出到模型响应完成前算 1 个并发。
- **并发限制按账号计，与 API Key 无关**：`deepseek-flash` 2500，`deepseek-v4-pro` 500。
- 超过并发 → **HTTP 429**。
- `user_id` 用于内容安全隔离 / KVCache 隔离 / 调度隔离（普通用户所有 `user_id` 合并计并发）。
- 文档**未给出** QPS/RPM 数值，也**未给出** `Retry-After` 头。`[实测]` 401 响应里也没见过 `Retry-After`。

→ 单用户 App 基本摸不到 2500 并发；429 更可能是共享出口 IP 或账号级突发。仍要按"可重试"处理（§8.6）。

---

## 8. Kotlin 实现清单（可直接照着写）

> 前提：遵守 BRIDGE.md —— Kotlin 侧负责注入 system 消息、注入 Key、超时、SSE 解析、错误归类；Web 层不碰 Key。
> 下面用 OkHttp + `okio.BufferedSource` 描述（无第三方 SSE 库，手写解析最稳）。

### 8.1 URL 与请求头

```
POST {baseUrl.trimEnd('/')}/chat/completions
```

- `baseUrl` 默认 `https://api.deepseek.com`（BRIDGE.md 的 Settings 默认值）→ 最终 URL `https://api.deepseek.com/chat/completions`。**不要**自己加 `/v1`（§1.3：文档只认不带 /v1 的路径；若要兼容 OpenAI 习惯的 baseUrl 输入，让用户自己填 `https://api.deepseek.com/v1`，代码只做 `trimEnd('/') + "/chat/completions"`，这样两种写法都能用）。
- 头 `[文档]`：
  - `Authorization: Bearer <apiKey>`（必需）
  - `Content-Type: application/json`
  - `Accept: text/event-stream`（仅 stream=true 时加，可选但推荐）
- `[推断]` 不要加 `Accept-Encoding`（OkHttp 自己管 gzip 且自动解压）；不要设 `User-Agent` 为浏览器的值。

### 8.2 请求体

```jsonc
{
  "model": "deepseek-flash",        // 见 §8.5 的取名策略
  "messages": [                      // 若 systemPrompt 非空，前插 {"role":"system","content":...}
    {"role": "user", "content": "hi"}
  ],
  "temperature": 1.0,                // 思考模式下会被忽略（不报错）
  "stream": true,
  "stream_options": {"include_usage": true},
  "max_tokens": 8192                 // 可选；省略则非思考 8K / 思考 64K
}
```

- **思考模式开关**（取代旧 R1 模型名）`[文档]`：`{"thinking":{"type":"disabled"}}` 关思考、`"enabled"` 开；或用 `reasoning_effort`（`none` 关，`low/high/max` 开）。两者都给时 `thinking.type` 优先。
- `stream_options` 只在 `stream:true` 时加，否则 400 `[文档]`。
- `messages` 里的 `content` 目前 BRIDGE.md 只传纯字符串；文档支持 content 数组（含 image/file part），本 App 用不到。

### 8.3 SSE 帧解析（最关键）

```kotlin
// 伪代码：OkHttp 异步 + 逐行读
val resp = call.execute()
if (!resp.isSuccessful) {                       // ★ 必须先判状态码（§1.4 实测 401 回的是 JSON 不是 SSE）
    val body = resp.body?.string().orEmpty()
    emitError(mapHttpError(resp.code, body))    // 归类见 §8.4
    return
}
val ctype = resp.header("Content-Type").orEmpty()
// [推断] 成功时服务端应回 text/event-stream；若拿到 application/json，说明是"2xx 但带错"的意外分支，按非流式整体解析
val src = resp.body!!.source()
while (true) {
    val line = src.readUtf8Line() ?: break      // 读到 EOF
    if (line.isEmpty()) continue                // 帧间空行
    if (!line.startsWith("data:")) continue     // 注释行 ": keep-alive"、event:/id: 等一律跳过
    val payload = line.removePrefix("data:").trim()
    if (payload == "[DONE]") break              // ★ 先判 [DONE]，它不是 JSON
    val chunk = json.parse(payload)             // 单帧解析失败：记 warn，continue，不要炸整条流
    val choice = chunk.choices.firstOrNull() ?: run { /* 理论上不会有空 choices；容错跳过 */ ; continue }
    choice.delta.reasoning_content?.takeIf { it.isNotEmpty() }?.let { emitReasoning(requestId, it) }
    choice.delta.content?.takeIf { it.isNotEmpty() }?.let { emitDelta(requestId, it) }
    chunk.usage?.let { pendingUsage = it }      // ★ usage 挂在末帧上（§6.4），先存着
    choice.finish_reason?.let { finishReason = it }
}
emitDone(requestId, finishReason ?: "stop", pendingUsage?.toBridgeUsage())
```

**五个必须做的容错**（每条都对应一个真实陷阱）：

1. **状态码先行**：非 2xx → 整包读 JSON，不进 SSE 解析（§1.4 实测）。
2. **`[DONE]` 先判等再 parse**：`data: [DONE]` 不是合法 JSON。
3. **`delta.content`/`delta.reasoning_content` 可能缺失或为空串**：空串不转发（BRIDGE.md 说"可能为空串"，但转发空串只会让 Web 层多做无意义渲染；首帧 `content:""` 就是例子）。
4. **`usage` 不是独立帧**：**不要**等一个"`choices` 为空的 usage 帧"（OpenAI 有、DeepSeek 明确说没有，§6.1/6.4）。正确做法是**每帧若有 `usage` 就覆盖保存**，流结束时用它。
5. **单帧 JSON 解析失败不要终止流**：`[推断]` 网关偶发截断/心跳混入时更稳妥；但要设"连续 N 次失败即中止"的保险。

补充：`readUtf8Line()` 按 `\n` 切分即可（`data: ` 前缀 + JSON 内不含裸换行，因为 JSON 里的换行必须转义）。若走 `BufferedSource.readUtf8LineStrict()` 要处理 EOF 异常。

### 8.4 错误归类（映射到 BRIDGE.md 的 `code`）

BRIDGE.md 规定 `code` ∈ `network|timeout|401|402|422|429|5xx|parse|unknown`，并且每个 `requestId` 最终**恰好**一条 `done|error|aborted`。

```kotlin
fun mapHttpError(status: Int, body: String): Err = when (status) {
    401 -> Err("401", "API Key 无效或已过期", retryable = false)
    402 -> Err("402", "账户余额不足，请充值后重试", retryable = false)
    400, 422 -> Err("422", "请求参数有误：${extractMessage(body)}", retryable = false)
    429 -> Err("429", "请求过于频繁，请稍后重试", retryable = true)
    in 500..599 -> Err("5xx", "服务器繁忙，请稍后重试", retryable = true)
    else -> Err("unknown", "请求失败($status)：${extractMessage(body)}", retryable = false)
}
// 400 与 422 都归到 BRIDGE 的 "422"（契约里没有 400 桶）；其余未列状态也归 unknown。
// extractMessage = 正则取 "message" 字段，取不到就截断 body 前 200 字。
```

- `IOException`/`SocketTimeoutException`/`UnknownHostException` → `network`；`InterruptedIOException`（OkHttp 读超时）→ `timeout`。
- `error.code` **不要**参与判定（§7.2 实测：401 的 `code` 是 `invalid_request_error`）。
- `message` 里嵌着 `(request_id: xxx)`，**原样带给用户没用**，但**建议单独抽出来写 logcat**，方便客诉对照 `x-ds-trace-id`。
- 切流（`abortChat`）→ 发 `{"type":"aborted"}`，不要发 error（BRIDGE.md 明确区分）。

### 8.5 模型名策略（应对 §5 的冲突）

`[推断]` 建议实现成"可配置 + 失败回退"，别把宝押在某一组名字上：

1. `Settings.model` 保留用户/默认值（BRIDGE.md 默认 `deepseek-chat`；**建议 lead 决定是否改成 `deepseek-flash`**，这属于契约层决策，我不擅自改）。
2. `testConnection` 先 `GET /models` 拿真实可用列表（响应结构见 §9），**以服务端返回为准**刷新下拉框。
3. 首次 `sendChat` 若收到 `400/422` 且 `message` 命中"model/模型"关键词，自动用 `/models` 返回的第一个模型重试一次，并把实际生效的模型名回写设置（附一条 toast 说明）。这样无论 `deepseek-chat` 还活着与否，App 都能跑起来。

思考模式与模型名解耦：**不要**再用"是不是 reasoner 模型"来决定是否显示思考气泡，改为看**请求里是否 `thinking.enabled` 或 `reasoning_effort != none`**。

### 8.6 超时建议

BRIDGE.md 已定：连接 20s / 读 300s。核对实测与文档后**建议保留，不作修改**：

| 项 | 建议值 | 依据 |
|---|---|---|
| `connectTimeout` | 20 s | BRIDGE.md 契约；[实测] 本机 connect ≈ 32 ms，20 s 极宽松，足够差的移动网 |
| `readTimeout`（单次 socket 读） | 300 s | BRIDGE.md 契约。⚠️ 语义是"两次字节之间"的空闲上限，不是总时长 |
| `callTimeout` | **不设或 ≥600 s** | `[推断]` 若设了 `callTimeout`，长思考会被硬砍。**必须显式设为 0（无限制）**，否则 OkHttp 会用默认 0 之外的策略意外中断长流 |
| 首字节（TTFT）超时 | `[推断]` 可选自建 60–120 s 看门狗 | `[实测]` 401 的 TTFB ≈ 0.19 s，但思考模型首 token 可能几十秒；不要用过短的 TTFT 判死 |
| `writeTimeout` | 20 s | 请求体很小 |
| `retryOnConnectionFailure` | `true`（OkHttp 默认） | **仅对幂等/未发出请求有效**；不要靠它替代 §8.7 的显式退避 |

思考模式还有个大坑：**`max_tokens` 缺省非思考 8K / 思考 64K（`max` 档 128K）**`[文档]`。响应可能很长，读超时按"字节间空闲"算才不会误杀。

### 8.7 429 / 5xx 指数退避

`[文档]` 无 `Retry-After`，无 QPS 数值 → 自己算。

```
base = 800ms, factor = 2, jitter = ±20%, maxAttempts = 3 (即最多 2 次重试), cap = 15s
delay(n) = min(cap, base * factor^(n-1)) * (1 + jitter)
建议序列：~0.8s → ~1.6s → 放弃并向 Web 层发 error(retryable=true)
```

- 只对 `429` / `500` / `502` / `503` / `504` / `insufficient_system_resource` 重试。
- **不要**对 `401/402/422/400` 重试。
- `[推断]` 流式请求一旦已经吐过 `delta` 就不能安全重试（会重复内容）→ **只在"还没收到任何 content/reasoning"时允许退避重试**；已吐字后失败一律 `error`，让 Web 层决定是否重发。
- 重试期间 Web 层应看到"正在重试"的状态；BRIDGE.md 没定义该事件，**建议先不发额外事件**（避免违约），最多在 `error.message` 里说明已重试 N 次。

### 8.8 取消（abortChat）

```kotlin
val jobs = ConcurrentHashMap<String, Pair<Call, Thread>>()   // requestId -> (Call, 工作线程)
// sendChat: store(call, thread)
// abortChat(requestId): 
//   1) call.cancel()          —— OkHttp 立刻关 socket，阻塞中的 read 抛 IOException("Canceled")
//   2) thread.interrupt()     —— 兜底（若用了自建线程/协程）
//   3) 在 finally 里判断：若已 cancel 则发 {"type":"aborted"}，不要再发 error
```

要点 `[推断]`：
- `call.cancel()` 会让 `source.readUtf8Line()` 抛 `IOException`；**必须用标志位区分"用户取消"与"网络断开"**，否则用户点停止会收到"网络错误"。
- 一定在 `finally` 里 `resp.close()` / `source.close()`，否则连接泄漏。
- 每个 `requestId` 只允许挂一个在途 Call；同一 id 重复 `sendChat` 先 cancel 旧的。
- 保证 BRIDGE.md 的"每个 requestId 恰好一条终态"：用一个 `AtomicBoolean finished` 在每个出口（done/error/aborted）`compareAndSet` 守卫。

### 8.9 `testConnection` 建议实现

`[文档]` `GET /models` 的 200 响应结构（`api/list-models.md` 原文示例）：

```json
{
  "object": "list",
  "data": [
    {
      "id": "deepseek-flash",
      "object": "model",
      "owned_by": "deepseek",
      "name": "DeepSeek-V4.1-Flash",
      "context_window": 1048576,
      "max_output_tokens": 393216,
      "input_modalities": ["text", "image"],
      "output_modalities": ["text"],
      "effort": { "supported_levels": ["low", "high", "max"], "default_level": "high" },
      "api_capabilities": { "anthropic_messages": { "system_prompt_update": "in-history" } }
    },
    {
      "id": "deepseek-v4-pro",
      "object": "model",
      "owned_by": "deepseek",
      "name": "DeepSeek-V4-Pro",
      "context_window": 1048576,
      "max_output_tokens": 393216,
      "input_modalities": ["text"],
      "output_modalities": ["text"],
      "effort": { "supported_levels": ["low", "high", "max"], "default_level": "high" },
      "api_capabilities": { "anthropic_messages": { "system_prompt_update": "leading-only" } }
    }
  ]
}
```

实现：
1. 计时 → `GET {baseUrl}/models`，带候选 key（**testConnection 的入参 key 优先于已存的 key**，BRIDGE.md §1 允许传 `apiKey`）。
2. `200` → 解析 `data[].id` 填 BRIDGE 的 `models` 数组，`latencyMs` 用实测 RTT，`message` 形如"连接成功 · 可用模型 N 个"。
3. `401` → `ok=false`，`message` 用中文（"API Key 无效或已过期"），**不要**把服务端含打码 key 的原文回给 Web。
4. 网络异常 → `ok=false` + `network` 文案。
5. `[推断]` 若要更严格，可再加 `GET /user/balance`（文档示例 `{"is_available":true,"balance_infos":[{"currency":"CNY","total_balance":"110.00","granted_balance":"10.00","topped_up_balance":"100.00"}]}`）来预判 402；但它多一次请求，可选。

---

## 9. 未知 / 待真实 key 复核（诚实清单）

| # | 未知项 | 为何没测出来 | 建议怎么补 |
|---|---|---|---|
| 1 | `/v1/chat/completions` 路由是否真实存在 | 鉴权先于路由，所有路径同响应；OPTIONS 被网关统一 200 | 拿真实 key 各打一次看 `200/404` |
| 2 | `deepseek-chat` / `deepseek-reasoner` 是否仍是可用别名 | 需要真实 key 才能过鉴权 | 真实 key + 两个旧名各打一次；或先 `GET /models` 看列表里有没有 |
| 3 | 402 的真实响应体与文案 | 需要余额为 0 的账号 | 无法造；代码按"只信状态码"处理即可（§7.3） |
| 4 | 400 / 422 的具体 `message` 文案 | 同上 | 真实 key + 故意传错参数 |
| 5 | 429 响应头是否含 `Retry-After` | 单机打不到 2500 并发 | 见 §8.7，已按"没有"设计 |
| 6 | 成功流式的响应头（是否 `Content-Type: text/event-stream`、是否 `Transfer-Encoding: chunked`） | 需要真实 key | 真实 key + `curl -N -i` 抓一次 |
| 7 | 服务端是否支持 HTTP/2 | 本机 curl 构建无 nghttp2 | 用 `curl --http2` 的构建或 OkHttp 日志看 `protocol=h2` |
| 8 | 首 token 延迟（TTFT）分布 | 只有 401 的 0.19 s，不是真 TTFT | 真实 key 跑 10 次统计，用于调 TTFT 看门狗 |
| 9 | `thinking` 默认开启对"非思考 UI"的影响 | 文档说默认思考开启 | 若不显式传 `thinking:{"type":"disabled"}`，`deepseek-chat` 心智下的 UI 会突然收到 `reasoning_content` —— 见 §10 |

---

## 10. 与 BRIDGE.md 的其余差异（提醒 lead，不擅自改）

1. **模型名**：见 §5（P0）。
2. **思考模式的表达方式变了**：文档时代是 `thinking`/`reasoning_effort` 参数；BRIDGE.md 的 `Settings` 里没有这两个字段。若要跟随文档，`Settings`/`ChatRequest` 需要加 `thinking` 开关（属于契约变更，只有 lead 能做）。**否则默认请求会走"思考开启"**（文档：`thinking` 与 `reasoning_effort` 都省略时思考默认开）——UI 会毫无预告地收到 `reasoning` 事件。
3. **`finishReason` 有 6 个值**，BRIDGE.md 只举了 `stop`。透传即可，但 Web 层要能处理 `length` / `content_filter` / `insufficient_system_resource` / `aborted` / `tool_calls`。
4. **`usage.cachedTokens`** 应取 `prompt_cache_hit_tokens`（不是 `prompt_tokens_details.cached_tokens`，虽然两者同值——前者是 DeepSeek 原生字段，后者是兼容别名）。
5. **`max_tokens` 默认值差异大**：非思考 8K vs 思考 64K（max 档 128K）。若 UI 有"输出长度"设置，需按模式给不同上限。

---

## 11. 复现命令（全部可粘贴执行，不含任何真实 key）

```bash
K=sk-00000000000000000000000000000000

# 1) 无 key
curl -i https://api.deepseek.com/models

# 2) 假 key
curl -i -H "Authorization: Bearer $K" https://api.deepseek.com/models

# 3) 两路径对比（结果不可用于判定路由，见 §1.3）
curl -i -X POST https://api.deepseek.com/v1/chat/completions \
  -H "Authorization: Bearer $K" -H "Content-Type: application/json" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}],"stream":false}'
curl -i -X POST https://api.deepseek.com/chat/completions \
  -H "Authorization: Bearer $K" -H "Content-Type: application/json" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}],"stream":false}'

# 4) stream:true + 假 key（确认回的是 JSON 不是 SSE）
curl -i -N -X POST https://api.deepseek.com/v1/chat/completions \
  -H "Authorization: Bearer $K" -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}],"stream":true,"stream_options":{"include_usage":true}}'

# 5) 路由判别实验
for p in /chat/completions /v1/chat/completions /models /v1/models /zzz-nope; do
  curl -s -o /dev/null -w "OPTIONS $p -> %{http_code}\n" -X OPTIONS "https://api.deepseek.com$p" \
    -H "Origin: https://example.test" -H "Access-Control-Request-Method: POST" \
    -H "Access-Control-Request-Headers: authorization,content-type"
done

# 6) 文档（注意：每个页面加 .md 后缀能拿到 OpenAPI 导出的纯 Markdown，比扒 HTML 干净得多）
for u in api/create-chat-completion api/list-models api/get-user-balance \
         zh-cn/quick_start/error_codes zh-cn/quick_start/pricing \
         zh-cn/quick_start/rate_limit zh-cn/guides/thinking_mode zh-cn/guides/kv_cache; do
  curl -sSL "https://api-docs.deepseek.com/$u.md" -o "$(echo $u | tr '/' '_').md"
done

# 7) 真实 key 时的流式抓包（留给后续验证）
# curl -N -i --max-time 120 -X POST https://api.deepseek.com/chat/completions \
#   -H "Authorization: Bearer $DEEPSEEK_API_KEY" -H "Content-Type: application/json" \
#   -d '{"model":"deepseek-flash","messages":[{"role":"user","content":"说一句话"}],"stream":true,"stream_options":{"include_usage":true},"thinking":{"type":"disabled"}}'
```

文档正文提取小工具（本次用的，可复用）：

```python
# strip.py <page.html>  ->  纯文本（Windows 下必须设 PYTHONIOENCODING=utf-8，否则 GBK 编码报错）
import re,sys,html
s=open(sys.argv[1],encoding='utf-8',errors='replace').read()
s=re.sub(r'(?is)<(script|style|svg|nav|footer)[^>]*>.*?</\1>',' ',s)
s=re.sub(r'(?is)</(p|div|li|tr|h1|h2|h3|h4|pre|table|section)>','\n',s)
s=re.sub(r'(?is)</t[dh]>',' | ',s)
s=re.sub(r'(?s)<[^>]+>',' ',s)
print(re.sub(r'\n\s*\n+','\n',re.sub(r'[ \t\xa0]+',' ',html.unescape(s))).strip())
```
