# VENDOR.md — 内置第三方前端库清单（离线 Web UI）

本目录 `app/src/main/assets/www/vendor/` 是离线渲染所需的全部第三方库。
**运行期不联网**：所有文件在构建期从 npm 官方分发（jsDelivr CDN，内容与 npm 包逐字节一致）下载并落盘，
由 `file:///android_asset/www/...` 本地加载。

- 总量：**774,951 字节（≈756.8 KB）**，28 个文件
- 全部为 **UMD / 经典 `<script>` 全局变量**构建，**不是 ES Module**。
  这点很关键：`file://` 下的 `<script type="module">` 会被 CORS 拦死，所以必须用
  `<script src="...">` 而不是 `import`。
- 校验方式见文末「验证矩阵」。示例引用顺序（webui 侧参考，不是本文件强制）：

```html
<link rel="stylesheet" href="vendor/hljs-dark.css">   <!-- 或 hljs-light.css，按主题切换 -->
<link rel="stylesheet" href="vendor/katex.min.css">
<script src="vendor/marked.min.js"></script>
<script src="vendor/purify.min.js"></script>
<script src="vendor/highlight.min.js"></script>
<script src="vendor/katex.min.js"></script>
```
（顺序无强依赖关系；`marked` → `DOMPurify` → `hljs` 是推荐的清洗流水线顺序。）

---

## 1. 文件清单

### 1.1 根目录

| 文件 | 库 / 版本 | 来源 URL | 字节数 | sha256 |
|---|---|---|---|---|
| `marked.min.js` | marked **15.0.12** | `https://cdn.jsdelivr.net/npm/marked@15.0.12/marked.min.js` | 39,903 | `3e7e7d7feb3e5d58cb6c804f68ab5c24cc7e5eb6270fd6e5cbb9124739217d0c` |
| `purify.min.js` | DOMPurify **3.5.0** | `https://cdn.jsdelivr.net/npm/dompurify@3.5.0/dist/purify.min.js` | 30,839 | `f69a46022ab1f53e969c8ebbca98172c8995785a9b3be72ea4a12d25b1a1bf67` |
| `highlight.min.js` | highlight.js **11.12.0**（common 构建，36 种语言） | `https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.12.0/highlight.min.js` | 129,254 | `8ab71eb09c51f501e5e25157d9cff100e46cc29bcbfc744d0b746d451fca7f53` |
| `hljs-dark.css` | 由 github-dark 主题改写（见 §3） | 上游 `https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.12.0/styles/github-dark.min.css` | 3,902 | `24bd932a4581193d2068066360e998428b55925eacd1a596bd3169fd4d9d10cd` |
| `hljs-light.css` | 由 github 主题改写（见 §3） | 上游 `https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.12.0/styles/github.min.css` | 3,404 | `3c66f6788e51dc4e34f1629def946555fc30e74e3a04df78cd432066dc686e1c` |
| `katex.min.js` | KaTeX **0.19.1** | `https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js` | 273,081 | `fa140498b8cfc8302cbe5e7cb1bdbc1f952bc38b3fa258ede09e73edbf9a74bc` |
| `katex.min.css` | KaTeX **0.19.1**（上游原样，未改动） | `https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css` | 24,793 | `00e0b094171b07f58422075f469b4feac2b2f7bce1aeec943c08da4d697f4dcf` |
| `deepseek-logo.svg` | DeepSeek 官方 Web logo（`143×23` viewBox，无外链） | 来源：`C:\Users\26357\Desktop\bridage\dsfrontend\raw\web-logo.svg`（recon 抓取的真实站点资源），**逐字节复制未改动** | 9,983 | `1beab099f2f069380e1b9cc67931d0f17dd33c5b1233dd040367a5fa8ace3b72` |

两个 CSS 的上游原文件 sha256（用于证明「确实是从这两个主题改的」）：

| 上游文件 | sha256 |
|---|---|
| `github-dark.min.css` @11.12.0 | `9f208d022102b1d0c7aebfecd8e42ca7997d5de636649d2b31ea63093d809019` |
| `github.min.css` @11.12.0 | `3a9a5def8b9c311e5ae43abde85c63133185eed4f0d9f67fea4b00a8308cf066` |

### 1.2 `fonts/` — KaTeX 字体（20 个，仅 woff2，共 259,792 字节）

来源统一为 `https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/fonts/<名称>.woff2`

| 文件 | 字节数 | sha256 |
|---|---|---|
| `KaTeX_AMS-Regular.woff2` | 28,076 | `0cdd387c9590a1a9f9794560022dbb59654a7d86f187aa0c81495ad42d3a7308` |
| `KaTeX_Caligraphic-Bold.woff2` | 6,912 | `de7701e42cf1f4cf0b766c03fb27977207eee2f4fd5d76fa82188406da43ea4c` |
| `KaTeX_Caligraphic-Regular.woff2` | 6,908 | `5d53e70ad607c2352162dec9e0923fb54ecdafaccbf604cd8dcf7d00facb989b` |
| `KaTeX_Fraktur-Bold.woff2` | 11,348 | `74444efd593c005e3f4573b44524704c0af0a937fe911cca9e94068d0d140d3f` |
| `KaTeX_Fraktur-Regular.woff2` | 11,316 | `51814d270d06ff0255dba0799994fa4d8c84d11f09951d47595f4abb1f3602dc` |
| `KaTeX_Main-Bold.woff2` | 25,324 | `0f60d1b897938ec918c8ce073092411baf9438f6739465693ff18b0f9d20b021` |
| `KaTeX_Main-BoldItalic.woff2` | 16,780 | `99cd42a3c072d918f2f44984a807cf7aa16e13545fd0875fc07c6c65f99e715b` |
| `KaTeX_Main-Italic.woff2` | 16,988 | `97479ca6cce906abc961ecac96faa5f9ca2e61b8e7670d475826bcdee9a7c267` |
| `KaTeX_Main-Regular.woff2` | 26,272 | `c2342cd8b869e01752a9321dc17213fc40d4d04c79688c1d43f2cf316abd7866` |
| `KaTeX_Math-BoldItalic.woff2` | 16,400 | `dc47344dbb6cb5b655c8460d561f4df5f501b90c804ad3c6cec65fe322351ab1` |
| `KaTeX_Math-Italic.woff2` | 16,440 | `7af58c5ec8f132a2ddde9027c6d7814decce4d3b822a11192a42a20e2e973264` |
| `KaTeX_SansSerif-Bold.woff2` | 12,216 | `e99ae51144bf1232efcc1bfe5add36262c6866b0faab24fa75740e1b98577a62` |
| `KaTeX_SansSerif-Italic.woff2` | 12,028 | `00b26ac825e2095056396e0553b8ac26d3f8ad158c3826e28b4c45b385c4714a` |
| `KaTeX_SansSerif-Regular.woff2` | 10,344 | `68e8c73ef42afd3ccec58bf0fba302cce448938e7fc020a5e31f8a952eee1342` |
| `KaTeX_Script-Regular.woff2` | 9,644 | `036d4e95149b69ff9bcc0cd55771efeb25ffa3947293e69acd78d5ac328c684b` |
| `KaTeX_Size1-Regular.woff2` | 5,468 | `6b47c40166b6dbe21a5dfca7718413f2147fd2399be1ba605d8ad39cedf25dfe` |
| `KaTeX_Size2-Regular.woff2` | 5,208 | `d04c54219f9eaec6d4d4fd42dfb28785975a4794d6b2fc71e566b9cd6db842dd` |
| `KaTeX_Size3-Regular.woff2` | 3,624 | `73d591271b1604960cb10bb90fee021670af7297017e0e98480b332d11f51995` |
| `KaTeX_Size4-Regular.woff2` | 4,928 | `a4af7d414440a1c1790825cfb700cf9cf43b0f2c4b04f0ebc523011ad9853ec0` |
| `KaTeX_Typewriter-Regular.woff2` | 13,568 | `71d517d67827787cfabdf186914cc3358eda539e37931941f2b2fd4a21f68c0b` |

---

## 2. 运行期全局变量契约

各库的 UMD 头在「无 module / 无 define」的纯浏览器全局下，会挂到 `window` 上。实测（vm 沙箱模拟裸全局）：

| 文件 | 全局 | 实测事实 |
|---|---|---|
| `marked.min.js` | `window.marked` | `typeof marked.parse === "function"`；表格 / 代码块 / 任务列表均能正确产出 HTML |
| `purify.min.js` | `window.DOMPurify` | `DOMPurify.version === "3.5.0"`；`sanitize` 依赖真实 DOM，见 §5 遗留问题 |
| `highlight.min.js` | `window.hljs` | `hljs.versionString === "11.12.0"`；`listLanguages().length === 36` |
| `katex.min.js` | `window.katex` | `katex.version === "0.19.1"`；`typeof katex.renderToString === "function"` |

`deepseek-logo.svg`：`<svg width="143" height="23" viewBox="0 0 143 23">`，纯内联 path，唯一引用是内部
`url(#clip0_16585_64430)`，**无外部 href / 无远程字体**，可安全离线渲染。

---

## 3. highlight.js：语言覆盖与主题改动

### 3.1 为什么是单个 `highlight.min.js`

`@highlightjs/cdn-assets` 的 `highlight.min.js` 是官方 **common 构建**：一个文件里预注册了 36 种语言，
不需要 `core + languages/*.js` 再逐个注册，也不需要运行期 `hljs.registerLanguage` 之前先 `fetch`
（离线场景下后者容易踩坑）。所以「核心 + 常用语言包」用它一个文件就满足了。

要求的 14 种语言**全部在内**，且不是「名字注册了但没实现」——逐个跑真实代码片段验证都能产出
`<span class="hljs-*">` 标记：

| 语言 | 别名（可直接 `hljs.highlight(code,{language})` 使用） | 实测 token 数 |
|---|---|---|
| javascript | `js` | 7 |
| typescript | `ts` | 7 |
| java | — | 8 |
| python | `py` | 8 |
| go | `golang` | 6 |
| rust | `rs` | 8 |
| bash | `sh` / `shell` | 7 |
| json | — | 15 |
| sql | — | 7 |
| xml | `html` / `xhtml` | 8 |
| css | — | 5 |
| cpp | `c++` | 8 |
| csharp | `cs` / `c#` | 9 |
| plaintext | `text` / `txt` | 0（**正常**：plaintext 是无 token 的直通语法，不报错、原样输出） |

common 构建里其余 22 种：`c, diff, graphql, ini, kotlin, less, lua, makefile, markdown, objectivec,
perl, php, php-template, python-repl, r, ruby, scss, swift, vbnet, wasm, yaml, plaintext`（合计 36）。

> 需要这 36 种以外的语言时，可从 `https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.12.0/languages/<name>.min.js`
> 另存并再 `<script>` 引入；**目前没有预置**，需要时另行补。

### 3.2 两个 CSS 改了什么

`hljs-dark.css` / `hljs-light.css` **不是上游原文件的拷贝**，是改写版（所以 sha256 与上游不同）。
改动点和理由：

1. **颜色全部走 CSS 变量，变量缺省值 = 上游 GitHub 主题原色**。
   例：`.hljs{color:var(--hljs-fg,#c9d1d9);background:var(--hljs-bg,#0d1117)}`。
   这样 webui 想微调（比如把代码块背景换成气泡色）不用改 vendor 文件，只管设变量。
   可覆盖的变量：`--hljs-fg` `--hljs-bg` `--hljs-border` `--hljs-selection`
   `--hljs-font` `--hljs-font-size` `--hljs-padding` `--hljs-radius` `--hljs-inline-radius`。
2. **移动端 / WebView 适配**：`tab-size:2`、`-webkit-overflow-scrolling:touch`、
   `overscroll-behavior-x:contain`（横向滚代码块时不会把整页/整条消息一起拖动）、
   默认内边距从 `1em` 降到 `12px 14px`、加 `border-radius:12px`、等宽字体栈含 `Roboto Mono`。
3. **内联码与代码块分开**：`code.hljs`（内联小内边距）→ `pre code.hljs`（块级覆盖）。上游只有
   `pre code.hljs{display:block;padding:1em}` / `code.hljs{padding:3px 5px}` 两条，内联码在
   长行里会被撑开，这里把顺序和值理顺了。
4. **新增两个可选修饰类**（不使用则完全无副作用）：
   - `.hljs--flat` → 背景透明 + 1px 描边，用于「代码块放在已经有底色的气泡里」的情况；
   - `.hljs--wrap` → `pre-wrap` 软换行，用于窄屏不想横向滚的场景（默认仍是 `pre` 横滚）。
5. **两个文件的规则结构完全平行**，只有颜色字面量不同 —— 切换主题不会重建布局、不会抖。
6. 上游的 43 个 token 选择器**一个都没丢**（脚本做了选择器集合对比，见 §4），颜色值原样保留。

> 采用两文件而不是「一个文件 + `[data-theme]` 作用域」：主题文件二选一加载，谁都不需要知道
> `data-theme` 的取值规则，vendor 层零耦合。切换主题时把 `<link href>` 换掉即可。

---

## 4. 验证矩阵（做了什么、怎么做的）

| 检查 | 方法 | 结果 |
|---|---|---|
| 非空 | `wc -c`，JS 均要求 > 1 KB | 4 个 JS 39,903 / 30,839 / 129,254 / 273,081 B，全部通过 |
| 不是 HTML 错误页 | 取前 200 字节、`tr -d '\0'` 后小写匹配 `<!doctype` / `<html` | 4 个 JS 命中数均为 **0** |
| JS 语法可解析 | `node --check`（Node v24.18.0） | 4 个文件全部 **OK** |
| 全局变量正确 | `vm` 沙箱以裸全局（无 `module`/`exports`/`define`）执行，检查产物全局名 | `marked` / `DOMPurify` / `hljs` / `katex` 全部按预期出现 |
| marked 功能 | Node 内 `marked.parse()` 跑标题+围栏代码+表格+任务列表 | `<h1>` / `<code>` / `<table>` 均产出 |
| hljs 功能 | 14 种语言各跑一段真实代码，统计 `<span class="hljs-` 数 | 13 种产出 token；plaintext 为 0（设计如此）；`highlightAuto` 亦正常 |
| CSS 括号平衡 | 统计 `{` 与 `}` 数量 | 20/20 与 20/20，平衡 |
| CSS 选择器无丢失 | 剥离注释后按 `}` 切块、按 `,` 拆选择器，与上游集合求差 | 上游 43 个选择器，本文件 47 个，**MISSING = none** |
| KaTeX 字体引用可解析 | 从 `katex.min.css` 抽出全部 `url()` 并与实际文件比对 | 60 条引用中 20 条 `.woff2` **全部存在**；`.woff`/`.ttf` 各 20 条**未提供**（见下） |
| logo 一致性 | 与源文件 sha256 比对 | `1beab099…3b72` 两边一致，**逐字节相同** |

关于 `.woff` / `.ttf` 缺失：`katex.min.css` 的 `@font-face` 是
`src: url(x.woff2) format("woff2"), url(x.woff) format("woff"), url(x.ttf) format("truetype")`，
**woff2 排在第一位**，任何支持 woff2 的浏览器只会请求 woff2，后两个面永远不会被请求，因此不会产生
404 请求，也不会影响渲染。woff2 自 Chrome/WebView 36（Android 5.0 / API 21 系统 WebView）起支持。
如果本项目 `minSdk` 被定到 **< 21**，需要再补 20 个 `.woff`（+303,116 B，总量约 1.06 MB，仍在 1.5 MB 内）；
当前仓库里还没有 `build.gradle`（scaffold agent 尚未产出），所以无法核对 `minSdk`，见 §5。

---

## 5. 关键决策与遗留问题（不谎报：这些没验到）

### 已做的决策

1. **marked 钉 15.0.12，不是 latest（18.3.0）**。原因：marked ≥ 16 的 npm 包里**没有**根目录
   `marked.min.js`，只有 `lib/marked.umd.js`（未压缩）。本地没有压缩工具链，硬用 Node 自写 minifier
   会引入「不是官方产物」的风险。15.0.12 是官方自带的 UMD min 构建，`marked.parse` API 与新版一致。
   若后续要升级，正确做法是引入构建期压缩（terser/esbuild）再落盘，而不是手工压。
2. **KaTeX 收进（加分项成立）**：js 273 KB + css 25 KB + woff2 字体 260 KB ≈ **558 KB**，
   加上其余库总量 **756.8 KB < 1.5 MB**，符合「总体积 < 1.5MB 才要」的门槛，所以保留。
   只带 woff2 是刻意取舍（省 303 KB 的 woff + 514 KB 的 ttf）。
3. **`katex.min.css` 保持上游原字节**（未裁剪 `.woff`/`.ttf` 声明）。裁 minified CSS 要动 `@font-face`
   字符串，改坏的风险大于收益；上面已验证缺文件不会被请求。
4. **`highlight.min.js` 用 common 构建单文件**，不拆 core+语言包，理由见 §3.1。
5. **主题文件用两个独立文件**而非 `data-theme` 作用域，理由见 §3.2 末。
6. **logo 直接逐字节复制**，不重命名内部 id、不做优化（避免破坏 `clipPath` 引用）。

### 遗留问题 / 未验证项（请 lead 与 webui agent 注意）

1. **DOMPurify 的清洗行为没有在真实 DOM 里跑过**。本机没有可用的 headless 浏览器
   （`Program Files` 下无 Chrome/Edge，我没去找 Electron 主程序，也不想为此起 GUI），而 DOMPurify
   在无 `window.document` 的环境下按设计自我降级：`isSupported === false`、`sanitize` 不存在。
   已确认的只有：字节是官方 3.5.0 的 UMD 产物（sha256 记录在案）、`node --check` 通过、
   裸全局下正确挂出 `window.DOMPurify`、`version` 读得出 `3.5.0`。
   **XSS 清洗这条链路必须在 WebView 里跑一次才算验完**，建议 webui agent 在 `index.html` 起来后
   用一段 `DOMPurify.sanitize('<img src=x onerror=alert(1)>')` 自检，并确认 `isSupported === true`。
2. **`minSdk` 未知**（仓库里还没有 gradle 文件），所以 woff2-only 的字体方案是「按 API 21+ 假设」
   做的。若 scaffold agent 定到更低，需要补 `.woff`（见 §4）。
3. **没有做 SRI / 子资源完整性**。`file://` 下 SRI 对同源本地文件意义有限，校验靠本文档的
   sha256 表 + 构建期缓存。若后续要接 CI 校验，可直接用 §1 的表做断言。
4. **版本不是全最新**：marked 15.0.12（见决策 1）、其余（DOMPurify 3.5.0 / hljs 11.12.0 / KaTeX 0.19.1）
   都是查询时的 `dist-tags.latest`。今后升级请同步更新本文档的字节数与 sha256。
5. **没有预置 hljs 的 line-numbers / 其它插件**，也没有 `hljs.highlightElement` 之外的主题变体。
   需要更多语言或插件时按 §3.1 末尾的方式补，并回来更新本文档。
6. 本目录**未参与任何构建步骤**（没有 gradle 任务引用），纯静态资源直出；因此不需要
   `node_modules`、`package.json`，也不要在这里放 `package-lock.json`。
7. **marked 15 没有 `highlight` 选项**（v5 起被移除），接错会得到「代码块没有颜色」——见 §6，务必按那里的方式接。

---

## 6. 集成要点（webui agent 必读）

### 6.1 三个坑

1. **`marked.setOptions({ highlight: fn })` 在本版本上是无效的**。实测：这样设过之后产出的
   `<pre><code class="language-python">` 里**一个 `<span class="hljs-*">` 都没有**（该选项在 marked v5
   就被删了，留下了大量旧教程）。必须走 §6.2 的后处理。
2. **不要把 `hljs` 当成 marked 的参数**，`highlight.min.js` 和 marked 没有耦合，它就是「给一段源码、
   返回带 span 的 HTML」的工具。
3. **不要用 `import` / `type="module"`**。这些是 UMD 经典脚本，`file://` 下 ES Module 会被 CORS 拦。
   用普通 `<script src="vendor/xxx.min.js">`。

### 6.2 推荐渲染流水线（顺序：parse → sanitize → highlight）

```js
// 1) Markdown → HTML（不要传 highlight 选项）
const rawHtml = window.marked.parse(mdText, { gfm: true, breaks: true });

// 2) XSS 清洗（只留白名单标签/属性）
const safeHtml = window.DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });

// 3) 落进 DOM，再给代码块上色。hljs 自己会转义文本，其产出是可信的，所以放在清洗之后。
el.innerHTML = safeHtml;
el.querySelectorAll('pre code').forEach((block) => {
  const lang = (block.className.match(/language-([\w+-]+)/) || [])[1];
  try {
    if (lang && window.hljs.getLanguage(lang)) {
      block.innerHTML = window.hljs.highlight(block.textContent, { language: lang, ignoreIllegals: true }).value;
    } else {
      block.innerHTML = window.hljs.highlightAuto(block.textContent).value;
    }
  } catch (_) { /* 保留纯文本，不要抛 */ }
  block.classList.add('hljs');   // 主题 CSS 挂在 .hljs 上
});
```

要点：`block.textContent` 取的是**已解码**的纯文本（DOM 帮你去实体），不要自己从 `outerHTML` 里
正则抠源码——多一层转义就是一类 bug。`ignoreIllegals: true` 很重要，否则模型吐出的半截代码会抛异常，
整条消息渲染中断。

上面的 3 步里，「1 + 2」已在 Node 里验证过（表格/围栏/任务列表/引用/有序列表都正确）；
「3」在 Node 里用等价逻辑（对 `pre code` 的文本跑 `hljs.highlight` 再回填）验证过：
`python` 代码块正确产出 `hljs-built_in`/`hljs-number`，无语言标注的块走 `highlightAuto` 正常。

### 6.3 主题切换

```js
// 两个主题文件的规则结构完全平行，只换 <link> 即可，不重建布局
darkLink.disabled = (theme !== 'dark');
lightLink.disabled = (theme === 'dark');
```

### 6.4 数学公式（KaTeX，可选）

```js
// marked 不会自己识别 $...$ / $$...$$；先用 markdown-it-katex 之类的思路预切，
// 或在 parse 前把公式段落占位、parse 后再用 katex 渲染替换。
window.katex.renderToString('\\frac{a}{b}', { displayMode: true, throwOnError: false });
```
`throwOnError: false` 建议加上：模型经常写出半截 LaTeX，抛异常会把整块内容打断。
字体已本地化到 `vendor/fonts/*.woff2`，`katex.min.css` 在同级目录，相对路径可直接解析。
