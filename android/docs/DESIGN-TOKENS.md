# DeepSeek 官方前端设计系统规格（反推）

> 数据来源：`dsfrontend/raw/main.4837ae20dc.css`（303,523 B）、`main.07dbace284.js`（1,666,669 B）、
> `default-vendors.d1ba088e82.js`、`06b59547.html`（commit-id `eec5cf91`）。
> 全部条目尽量给**可复现的 grep 证据**（类名 / 变量名 / 字面量）。
> 找不到的一律写「未观察到」，不做推测性编造；少量由两个已知量算出的值标「推算」。
>
> 配套文件：`docs/design-tokens.css`（可直接 `@import`）。

---

## 0. 主题机制（先看这条，否则后面两套变量会搞错）

官方**不是**用 `data-theme`，而是：

```js
// main.07dbace284.js
"light"===e ? (document.body.classList.remove("dark"), document.body.classList.add("light"),
               document.body.removeAttribute("data-ds-dark-theme"))
            : (document.body.classList.remove("light"), document.body.classList.add("dark"),
               document.body.dataset.dsDarkTheme = "dark")
// 切换期间临时加 class "change-theme"
```

- 深色判定：`body[data-ds-dark-theme]`（值 `"dark"`）；同时 body 上有 `dark` / `light` class。
- CSS 里的两套变量就挂在 `body{}` 与 `body[data-ds-dark-theme]{}` 上：
  `body{…153 decls…}` / `body[data-ds-dark-theme]{…153 decls…}`。
- **本工程**（见 `docs/BRIDGE.md`）约定用 `document.documentElement.dataset.theme`。
  所以 `docs/design-tokens.css` 同时支持两种：`[data-theme="dark"]` 与 `body[data-ds-dark-theme]`。

变量分三层，抄的时候按层抄：

| 层 | 前缀 | 数量 | 说明 |
|---|---|---|---|
| 静态色阶 | `--dsw-static-*` | 72 | 原始色板，明暗两套**完全相同**（唯一例外 `neutral-bluish-60`） |
| 语义别名 | `--dsw-alias-*` / `--dsw-specific-*` | 153 | 明暗两套不同，业务代码只用这一层 |
| 组件默认值 | `--dsl-*` | ~600 | 组件级（按钮/输入/弹窗…），多数是 `var()` 引用前两层 |

---

## 1. 调色板

### 1.1 静态色阶（明暗共用）

证据：`body{--dsw-static-…}` 与 `body[data-ds-dark-theme]{--dsw-static-…}` 两块，各 72 条，逐条比对一致。

**DeepSeek 品牌蓝（主色）**

| Token | Hex | 用途（在 CSS 中的实际引用） |
|---|---|---|
| `--dsw-static-deepseek-50` | `#edf3fe` | 用户气泡底色（light）、ghost 按钮底 |
| `--dsw-static-deepseek-100` | `#e4edfd` | 侧栏导航选中强调、ghost hover |
| `--dsw-static-deepseek-200` | `#d3e2ff` | 气泡高亮（light） |
| `--dsw-static-deepseek-300` | `#b7c8fe` | ghost 激活描边（light） |
| `--dsw-static-deepseek-400` | `#679efe` | 深色主色、深色品牌文字、info hover(dark) |
| `--dsw-static-deepseek-450` | `#5686fe` | **深色 `--dsw-alias-brand-primary`**、light 主按钮 hover |
| `--dsw-static-deepseek-500` | `#3964fe` | **浅色 `--dsw-alias-brand-primary`**、发送按钮底色 |
| `--dsw-static-deepseek-600` | `#4868b2` | 深色 ghost 激活描边 |
| `--dsw-static-deepseek-700-delete` | `#2f4c8f` | 原变量名带 `-delete`（官方自己标记为废弃） |
| `--dsw-static-deepseek-800` | `#34415b` | 深色 ghost 激活 hover、深色 business-tertiary |
| `--dsw-static-deepseek-900` | `#283142` | 深色 ghost 激活底 |

**中性（纯灰）**：`00 #fff` `50 #fafafa` `100 #f5f5f5` `150 #ededed` `200 #e5e5e5` `250 #dcdcdc`
`300 #d4d4d4` `400 #a2a4a6` `500 #7f8287` `550 #65676b` `600 #545557` `700 #3c3c3d`
`800 #292929` `850 #212123` `900 #0f0f0f` `1000 #000`

**中性偏蓝（真正在用的灰）**

| Token | Hex |
|---|---|
| `--dsw-static-neutral-bluish-00` | `#fff` |
| `--dsw-static-neutral-bluish-50` | `#f9fafb` |
| `--dsw-static-neutral-bluish-60` | **light `#f5f6f7` / dark `#f9fafb`（唯一明暗不同的一条静态色）** |
| `--dsw-static-neutral-bluish-75` | `#f1f3f5` |
| `--dsw-static-neutral-bluish-100` | `#ebeef2` |
| `--dsw-static-neutral-bluish-150` | `#e9ecf2` |
| `--dsw-static-neutral-bluish-200` | `#e1e5ee` |
| `--dsw-static-neutral-bluish-300` | `#cfd3d6` |
| `--dsw-static-neutral-bluish-400` | `#adb2b8` |
| `--dsw-static-neutral-bluish-500` | `#979da6` |
| `--dsw-static-neutral-bluish-600` | `#81858c` |
| `--dsw-static-neutral-bluish-700` | `#61666b` |
| `--dsw-static-neutral-bluish-750` | `#43454a` |
| `--dsw-static-neutral-bluish-800` | `#353638` |
| `--dsw-static-neutral-bluish-850` | `#2c2c2e` |
| `--dsw-static-neutral-bluish-875` | `#232324` |
| `--dsw-static-neutral-bluish-900` | `#1b1b1c` |
| `--dsw-static-neutral-bluish-950` | `#151517` |
| `--dsw-static-neutral-bluish-1000` | `#0f1115` |

**功能色**

- 红 `-50 #fef2f2` `-100 #fee2e2` `-400 #f25a5a` `-500 #ef4444` `-600 #ec1313` `-900 #570c0c`
- 绿 `-100 #e6faed` `-400 #4ed17e` `-500 #22c55e` `-900 #233c2c`
- 琥珀 `-100 #fef5e7` `-400 #f7ad31` `-500 #f59e0b` `-600 #dd8629` `-900 #27241f`
- 蓝（辅助）`-50 #eff6ff` `-50p #eaf3ff` `-75 #e5f0ff` `-100 #dbeafe` `-300 #93c5fd`
  `-400 #60a5fa` `-450 #4d93f8` `-500 #3b82f6` `-600 #2563eb` `-800 #1e40af` `-950 #172554`

### 1.2 语义别名 —— 浅色套（`body`）

| Token | 值 | 用途 |
|---|---|---|
| `--dsw-alias-bg-base` | `neutral-bluish-00` `#fff` | 页面底 |
| `--dsw-alias-bg-layer-1/2/3` | 全部 `#fff` | 浅色下三层底同色，靠 shadow 分层 |
| `--dsw-alias-bg-overlay` | `neutral-bluish-150` `#e9ecf2` | 悬浮层 |
| `--dsw-alias-bg-mask-1/2/3` | `rgba(0,0,0,.24)` / `.12` / `.48` | 遮罩 |
| `--dsw-alias-bg-mask-photo` | `rgba(0,0,0,.88)` | 图片遮罩 |
| `--dsw-alias-bg-skeleton` | `rgba(0,0,0,.04)` | 骨架屏 |
| `--dsw-alias-bg-module-platform` | `neutral-bluish-60` `#f5f6f7` | 模块基座 |
| `--dsw-alias-border-l1` | `rgba(0,0,0,.04)` | 最弱分隔线 |
| `--dsw-alias-border-l2` | `rgba(0,0,0,.1)` | 通用边框（输入框、卡片） |
| `--dsw-alias-border-l2-darkmode-thin` | `rgba(0,0,0,.1)` | 输入框主边框专用 |
| `--dsw-alias-border-l3` | `rgba(0,0,0,.12)` | |
| `--dsw-alias-border-l4` | `rgba(0,0,0,.16)` | 最强 |
| `--dsw-alias-label-primary` | `neutral-bluish-1000` `#0f1115` | 正文 |
| `--dsw-alias-label-secondary` | `neutral-bluish-700` `#61666b` | 次要 |
| `--dsw-alias-label-tertiary` | `neutral-bluish-600` `#81858c` | 三级/placeholder(输入框) |
| `--dsw-alias-label-caption` | `neutral-bluish-400` `#adb2b8` | 说明文字/**输入框 placeholder** |
| `--dsw-alias-label-dimmed` | `neutral-bluish-200` `#e1e5ee` | 极弱 |
| `--dsw-alias-label-primary-inverted` | `#fff` | 反色文字 |
| `--dsw-alias-label-primary-foreground` | `#fff` | 主按钮上的文字 |
| `--dsw-alias-brand-primary` | `deepseek-500` **`#3964fe`** | 主色 |
| `--dsw-alias-brand-text` | `deepseek-500` `#3964fe` | 品牌文字/caret |
| `--dsw-alias-brand-primary-invert` | `deepseek-500` | |
| `--dsw-alias-button-primary-fill` | `= brand-primary` | 发送按钮底 |
| `--dsw-alias-button-primary-hover` | `deepseek-450` `#5686fe` | |
| `--dsw-alias-button-primary-dimmed` | `deepseek-400` `#679efe` | |
| `--dsw-alias-button-contrast-fill` | `neutral-bluish-700` `#61666b` | 高对比按钮 |
| `--dsw-alias-button-elevated-fill` | `#fff` | 浮起按钮 |
| `--dsw-alias-button-floating-fill` | `#fff` / hover `neutral-bluish-75` | 悬浮球 |
| `--dsw-alias-button-ghost-active-fill` | `deepseek-50` | |
| `--dsw-alias-button-ghost-active-border` | `deepseek-300` | |
| `--dsw-alias-button-info-fill` | `deepseek-500` | |
| `--dsw-alias-button-tool-bar-fill` | `rgba(84,85,87,.5)` | 代码块工具条 |
| `--dsw-alias-interactive-bg-hover` | `rgba(38,49,72,.06)` | 通用 hover（**注意是深蓝灰而不是纯黑**） |
| `--dsw-alias-interactive-bg-hover-accent` | `rgba(38,49,72,.14)` | |
| `--dsw-alias-interactive-bg-active` | `rgba(38,49,72,.1)` | |
| `--dsw-alias-interactive-bg-hover-danger` | `rgba(236,19,19,.05)` | |
| `--dsw-alias-state-error-primary` | `red-600` `#ec1313` | |
| `--dsw-alias-state-success-primary` | `green-500` `#22c55e` | |
| `--dsw-alias-state-warn-primary` | `amber-500` `#f59e0b` | |
| `--dsw-alias-state-business-primary` | `deepseek-500` | |
| `--dsw-alias-markdown-code-block` | `neutral-bluish-50` `#f9fafb` | 代码块底 |
| `--dsw-alias-markdown-code-block-banner` | `neutral-bluish-50` | 代码块顶栏底 |
| `--dsw-alias-markdown-inline-code` | `neutral-bluish-100` `#ebeef2` | 行内代码 |
| `--dsw-alias-markdown-tag` | `neutral-bluish-75` | |
| `--dsw-alias-markdown-citation` | `neutral-bluish-100` | 引用角标 |
| `--dsw-alias-scrollbar-bg-l1/l2` | `neutral-200` `#e5e5e5` | |
| `--dsw-alias-scrollbar-hover-l1/l2` | `neutral-300` `#d4d4d4` | |
| `--dsw-alias-toast-bg` | `neutral-bluish-800` `#353638` | |
| `--dsw-alias-tooltip-bg` | `neutral-bluish-850` `#2c2c2e` | |
| `--dsw-specific-bubble` | `deepseek-50` **`#edf3fe`** | **用户消息气泡底** |
| `--dsw-specific-bubble-highlight` | `deepseek-200` `#d3e2ff` | 气泡高光 |
| `--dsw-specific-input-major` | `neutral-bluish-00` `#fff` | **输入框底** |
| `--dsw-specific-login-input` | `neutral-bluish-50` | 登录输入框 |
| `--dsw-specific-sidebar-fill` | `neutral-bluish-50` `#f9fafb` | **侧栏底** |
| `--dsw-specific-sidebar-nav-item-active` | `neutral-bluish-100` `#ebeef2` | 侧栏选中项 |
| `--dsw-specific-sidebar-nav-item-active-accent` | `deepseek-100` | 选中项强调色 |
| `--dsw-specific-sidebar-nav-item-hover` | `neutral-bluish-75` `#f1f3f5` | |
| `--dsw-specific-selector` | `neutral-bluish-75` | 下拉/选择器底 |
| `--dsw-specific-menu` | `= bg-layer-3` | 菜单底 |
| `--dsw-specific-tip` | `neutral-bluish-60` | |

### 1.3 语义别名 —— 深色套（`body[data-ds-dark-theme]`）

只列与浅色**不同**的（其余同名同值）：

| Token | 深色值 |
|---|---|
| `--dsw-alias-bg-base` | `neutral-bluish-950` **`#151517`** |
| `--dsw-alias-bg-layer-1` | `neutral-bluish-875` `#232324` |
| `--dsw-alias-bg-layer-2` | `neutral-bluish-850` `#2c2c2e` |
| `--dsw-alias-bg-layer-3` | `neutral-bluish-800` `#353638` |
| `--dsw-alias-bg-overlay` | `neutral-bluish-750` `#43454a` |
| `--dsw-alias-bg-mask-1` | `rgba(0,0,0,.5)` |
| `--dsw-alias-bg-mask-2` | `rgba(0,0,0,.2)` |
| `--dsw-alias-bg-skeleton` | `rgba(255,255,255,.08)` |
| `--dsw-alias-border-l1` | `rgba(255,255,255,.06)` |
| `--dsw-alias-border-l2` | `rgba(255,255,255,.12)` |
| `--dsw-alias-border-l2-darkmode-thin` | `rgba(255,255,255,.06)` |
| `--dsw-alias-border-l3` | `rgba(255,255,255,.16)` |
| `--dsw-alias-border-l4` | `rgba(255,255,255,.2)` |
| `--dsw-alias-label-primary` | `neutral-bluish-50` `#f9fafb` |
| `--dsw-alias-label-secondary` | `neutral-bluish-300` `#cfd3d6` |
| `--dsw-alias-label-tertiary` | `neutral-bluish-400` `#adb2b8` |
| `--dsw-alias-label-caption` | `neutral-bluish-600` `#81858c` |
| `--dsw-alias-label-dimmed` | `neutral-bluish-750` `#43454a` |
| `--dsw-alias-label-primary-inverted` | `neutral-bluish-800` |
| `--dsw-alias-brand-primary` | `deepseek-450` **`#5686fe`** |
| `--dsw-alias-brand-text` | `deepseek-400` `#679efe` |
| `--dsw-alias-brand-primary-invert` | `neutral-bluish-00` |
| `--dsw-alias-button-primary-hover` | `deepseek-500` `#3964fe` |
| `--dsw-alias-button-primary-dimmed` | `neutral-bluish-750` |
| `--dsw-alias-button-contrast-fill` | `neutral-bluish-50` |
| `--dsw-alias-button-elevated-fill` | `neutral-bluish-750` |
| `--dsw-alias-button-floating-fill` | `neutral-bluish-850` / hover `neutral-bluish-800` |
| `--dsw-alias-button-ghost-active-fill` | `deepseek-900` |
| `--dsw-alias-button-ghost-active-border` | `deepseek-600` |
| `--dsw-alias-interactive-bg-hover` | `rgba(255,255,255,.08)` |
| `--dsw-alias-interactive-bg-hover-accent` | `rgba(255,255,255,.24)` |
| `--dsw-alias-interactive-bg-active` | `rgba(255,255,255,.14)` |
| `--dsw-alias-interactive-bg-hover-danger` | `rgba(242,90,90,.15)` |
| `--dsw-alias-state-error-primary` | `red-400` `#f25a5a` |
| `--dsw-alias-markdown-code-block` | `neutral-bluish-900` `#1b1b1c` |
| `--dsw-alias-markdown-code-block-banner` | `neutral-bluish-850` `#2c2c2e` |
| `--dsw-alias-markdown-inline-code` | `neutral-bluish-850` `#2c2c2e` |
| `--dsw-alias-markdown-citation` | `neutral-bluish-800` |
| `--dsw-alias-scrollbar-bg-l1/l2` | `neutral-700` / `neutral-600` |
| `--dsw-alias-toast-bg` | `neutral-bluish-750` |
| `--dsw-alias-tooltip-bg` | `neutral-bluish-750` |
| `--dsw-specific-bubble` | `neutral-bluish-850` **`#2c2c2e`** |
| `--dsw-specific-bubble-highlight` | `neutral-bluish-750` |
| `--dsw-specific-input-major` | `neutral-bluish-850` `#2c2c2e` |
| `--dsw-specific-login-input` | `neutral-bluish-900` |
| `--dsw-specific-sidebar-fill` | `neutral-bluish-900` `#1b1b1c` |
| `--dsw-specific-sidebar-nav-item-active` | `neutral-bluish-750` |
| `--dsw-specific-sidebar-nav-item-hover` | `neutral-bluish-850` |
| `--dsw-specific-selector` | `neutral-bluish-750` |
| `--dsw-specific-tip` | `neutral-bluish-800` |

> 证据（取一行原文）：
> `body[data-ds-dark-theme]{--dsw-alias-bg-base:var(--dsw-static-neutral-bluish-950);…--dsw-specific-bubble:var(--dsw-static-neutral-bluish-850);…}`

---

## 2. 字体

### 2.1 字体栈

```css
/* :root,page{…} */
--dsw-font-family:"quote-cjk-patch","Inter",system-ui,-apple-system,BlinkMacSystemFont,
  "Segoe UI",Roboto,Oxygen,Ubuntu,Cantarell,"Open Sans","Helvetica Neue",sans-serif;
font-variant-ligatures:no-contextual;
```

```css
/* body,page,.ds-theme{…} */
--ds-font-family-code: Menlo, Monaco, Consolas, "Cascadia Mono", "Ubuntu Mono",
  "DejaVu Sans Mono", "Liberation Mono", "JetBrains Mono", "Fira Code", Cousine,
  "Roboto Mono", "Courier New", Courier, sans-serif, system-ui;
```

要点：

- 首位 `"quote-cjk-patch"` 是**私有字体**（用 `@font-face` 补中文标点/引号宽度），
  你的 App 拿不到，**去掉即可**，从 `"Inter"` 开始。
- `font-variant-ligatures:no-contextual` 是**故意关掉连字上下文替换**（避免中文语境里 fi/ff 变形）。
- 代码字体是**一长串 fallback**，没有单一主字体。

### 2.2 字号阶梯（组件级 `--ds-*`，`body,page,.ds-theme{}` 里 25 条）

| 档 | font-size | line-height | 行高比 |
|---|---|---|---|
| `--ds-font-size-xs` | 10px | `--ds-line-height-xs` 18px | 1.80 |
| `--ds-font-size-xsp` | 11px | `--ds-line-height-xsp` 19.5px | 1.77 |
| `--ds-font-size-s` | 12px | `--ds-line-height-s` 21px | 1.75 |
| `--ds-font-size-sp` | 13px | `--ds-line-height-sp` 23px | 1.77 |
| `--ds-font-size-m` | 14px | `--ds-line-height-m` 25px | 1.79 |
| `--ds-font-size-l` | 16px | `--ds-line-height-l` 28px | 1.75 |

`--ds-font-weight-strong:600`（该块内 600；另一个块里也出现过 500，取 600 为主）。
`--ds-control-height-xs/s/m/l/xl` = **28 / 32 / 36 / 40 / 44 px**（`l` 另有一处 48px 变体）。

### 2.3 排版组合（`--dsw-font-*` 简写，直接抄这一层最省事）

| Token | 值 |
|---|---|
| `--dsw-font-xl-24` | `600 24px/32px var(--dsw-font-family)` |
| `--dsw-font-l-20` | `500 20px/28px` |
| `--dsw-font-m-18` | `500 16px/28px` |
| `--dsw-font-base-16` | `16px/24px` |
| `--dsw-font-base-strong-16` | `500 16px/24px` |
| `--dsw-font-s-14` | `14px/22px` |
| `--dsw-font-s-strong-14` | `500 14px/22px` |
| `--dsw-font-xs-13` | `13px/20px` |
| `--dsw-font-xs-strong-13` | `500 13px/20px` |
| `--dsw-font-xxs-12` | `12px/18px` |
| `--dsw-font-xxs-strong-12` | `500 12px/18px` |
| `--dsw-font-xxxs-11` | `11px/14px` |
| `--dsw-font-xxxs-strong-11` | `500 11px/14px` |

Markdown 正文/标题（`--dsw-font-markdown-*`，同一块，58 条）：

| Token | 值 |
|---|---|
| `h1` | `700 24px/34px` |
| `h2` | `700 22px/32px` |
| `h3` | `700 20px/30px` |
| `h4` | `600 16px/28px` |
| `base`（回答正文） | `16px/28px` |
| `base-strong` | `600 16px/28px` |
| `base-italic` | `italic 16px/28px` |
| `small` | `14px/24px` |
| `table` | `15px/25px` |
| `table-head` | `500 15px/25px` |
| `code`（行内） | `14px/22px var(--ds-font-family-code)` |
| `code-block`（块） | `13px/22px var(--ds-font-family-code)` |

> 注意：**回答正文是 16/28（28px 行高），不是 24**。输入框才是 16/24。
> 证据：`--dsw-font-markdown-base:16px/28px var(--dsw-font-family)`、
> `--dsw-font-markdown-code-block-font-size:13px`。

---

## 3. 圆角阶梯

频率统计（`grep -o 'border-radius:[^;}]*' | sort | uniq -c`）：`50%`×20、`10px`×17、`12px`×15、
`16px`×12、`8px`×10、`6px`×6、`4096px`×6、`100px`×6、`22px`×5、`24px`×4。

结论——官方实际只用这几个值：

| 值 | 语义 | 证据 |
|---|---|---|
| `4px` | 极小（角标/内嵌） | 字面量 ×3 |
| `6px` | 小（链接、checkbox、`--dsl-a-border-radius`） | `--dsl-a-border-radius:6px`、`--dsl-checkbox-border-radius:6px` |
| `8px` | 控件级（按钮/下拉项/分段） | `--dsl-button-border-radius:8px`、`--dsl-dropdown-menu-option-border-radius:8px` |
| `10px` | 输入类默认 | `--dsl-input-border-radius:10px`、`--dsl-textarea-border-radius:10px`、`--dsl-select-border-radius:10px` |
| `12px` | 卡片/代码块/菜单/Toast | `--dsl-code-block-border-radius:12px`、`--dsl-dropdown-menu-border-radius:12px`、`--dsl-toast-border-radius:12px` |
| `16px` | 大面板/紧凑输入栏 | `._9d6668a{border-radius:16px}`、`._1e224f9{border-radius:16px}`、`._25c7358{border-radius:16px}` |
| `22px` | **用户气泡** | `.fbb737a4{border-radius:22px}`、`--dsl-input-border-radius:22px` |
| `24px` | **聊天输入框** & 模态框 | `._77cefa5{border-radius:24px}`、`--dsl-modal-content-border-radius:24px` |
| `28px` | 圆形按钮半径写法 | `.a2a24578{border-radius:28px}`、`--ds-auth-input-radius:28px` |
| `50%` | 正圆（头像、图标按钮） | `.ede5bc47{border-radius:50%}` |
| `999px` / `100px` / `120px` / `4096px` | 全圆胶囊 | `--dsl-button-border-radius:4096px`、`--ds-auth-primary-button-radius:4096px`、`.a1e3bb8c{border-radius:999px}` |

> `4096px` 是官方的「无脑全圆」hack（大数保证任意高度都是胶囊）。

---

## 4. 间距阶梯

没有 `--space-*` 变量（**未观察到**）。只有字面量，按频率取众数：

`gap`：**4px**(19) > 8px(16) > 6px(13) > 12px(9) > 2px(6) > 16px(4) > 3px(3) > 24px/20px/14px/10px(各2)
`padding`：`0 14px`(11) > `0 10px`(8) > `0 12px`(6) > `4px`(4) > `2px`(4) > `16px`(4) > `12px`(4) > `8px 14px`(3)

可归纳的阶梯：**2 / 4 / 6 / 8 / 10 / 12 / 14 / 16 / 20 / 24 / 32**，
最常用的是 **4 / 6 / 8 / 12**。组件级实测值可照抄：

| 组件 | padding / gap | 证据 |
|---|---|---|
| 代码块顶栏 | `padding:9px 14px` | `.md-code-block-banner{padding:9px 14px}` |
| 代码块内容 | `paddding:16px`（原文 `padding:16px`） | `.md-code-block>pre{padding:16px}` |
| 用户气泡 | `padding:10px 16px` | `.fbb737a4{padding:10px 16px}` |
| 输入框内边距 | 上 `12px` / 左 `16px` / 右 `12px` | `._77cefa5 ._27c9245{padding-left:16px;padding-right:12px;padding-top:var(--input-padding-top)}`，`--input-padding-top:12px` |
| 输入框底部功能行 | `padding:12px` | `._77cefa5 .ec4f5d61{padding:12px}` |
| 紧凑输入栏 | `padding:10px 12px 10px 10px`，`gap:6px` | `._9d6668a{…gap:6px;padding:10px 12px 10px 10px}` |
| 消息列表左右留白 | `44px`（≥1024）/ `36px` | `:root{--message-list-padding-horizontal:44px}` |
| 侧栏导航项 | `padding:6px 2px 6px 6px`，字号 14px | `._2afd28d{padding:6px 2px 6px 6px}` |
| Toast | `padding:12px 18px` | `--dsl-toast-padding:12px 18px` |
| 模态框 | 上/下 `22px`，左/右 `24px` | `--dsl-modal-padding-top:22px` 等 |
| 下拉菜单 | 容器 `4px`，项 `8px 10px`（高 24px） | `--dsl-dropdown-menu-padding:4px`、`--dsl-dropdown-menu-option-padding:8px 10px` |

---

## 5. 阴影

全部定义在 `body{}`（`--dsw-shadow-*`），**深色主题不覆盖**（深色块只有 2 条，且是渐变）：

```css
--dsw-shadow-lv1:      0 2px 4px 0 rgba(0,0,0,.05);
--dsw-shadow-lv1-blur: 0 4px 12px 0 rgba(0,0,0,.02);
--dsw-shadow-lv2:      0 4px 12px 0 rgba(0,0,0,.02), 0 2px 8px 0 rgba(0,0,0,.04);
--dsw-shadow-lv3:      0 0 1px 0 rgba(0,0,0,.2), 0 0 4px 0 rgba(0,0,0,.02), 0 12px 32px 0 rgba(0,0,0,.08);
--dsw-mask-blur:       blur(2px);
```

另有两处**内联字面量**阴影，比 token 更淡、带一点蓝调：

- 输入框聚焦/抬起：`box-shadow:0 4px 12px rgba(0,0,0,.02),0 2px 2px rgba(72,104,178,.01),0 30px 60px rgba(72,104,178,.03)`
  → `._77cefa5._9996a53`（并有一条 `[data-ds-dark-theme] … {box-shadow:none}`：**深色下该阴影被取消**）
- 输入框常态轻浮起：`box-shadow:0 4px 10px rgba(0,0,0,.02),0 2px 4px rgba(0,0,0,.04)` → `._77cefa5._3d616d3`
- 按钮描边阴影：`0 1px 2px rgba(72,104,178,.02), 0 2px 4px rgba(106,111,117,.08)` → `--dsl-button-box-shadow`

渐变 token（思考区遮罩用）：

```css
--dsw-linear-gradient-think:      linear-gradient(180deg,#fff 20.19%,rgba(255,255,255,0) 100%);      /* light */
--dsw-linear-gradient-think:      linear-gradient(180deg,#151517 20.19%,rgba(21,21,23,0) 100%);      /* dark  */
--dsw-linear-think-select:        linear-gradient(180deg,#f5f6f7 20.19%,rgba(245,246,247,0) 100%);   /* light */
--dsw-linear-think-select:        linear-gradient(180deg,#232325 20.19%,rgba(35,35,37,0) 100%);      /* dark  */
```

---

## 6. 动效

```css
--ds-transition-duration:      .2s;   /* 默认 */
--ds-transition-duration-fast: .1s;
--ds-transition-duration-slow: .3s;
--ds-ease-out:    cubic-bezier(0, 0, .2, 1);
--ds-ease-in:     cubic-bezier(.4, 0, 1, 1);
--ds-ease-in-out: cubic-bezier(.4, 0, .2, 1);
```

（即 Material 标准缓动。）

实际用法高频组合：`background-color/color/box-shadow var(--ds-transition-duration) var(--ds-ease-in-out)`、
`transform var(--ds-transition-duration-slow) var(--ds-ease-in-out)`。

其他实测：

- 侧栏收起展开：`transition:transform var(--ds-transition-duration-slow) var(--ds-ease-in-out), max-width var(--ds-transition-duration-slow) var(--ds-ease-in-out)` → `.dc04ec1d`
- 侧栏遮罩：`.4` 黑 + `.3s ease-in-out` 透明度 → `._4cbcd96{background-color:rgba(0,0,0,.4)}`
- 按钮底色：`transition:background .2s`（发送按钮专用，没走变量）→ `._52c986b{transition:background .2s}`
- 主题切换：加 `class="change-theme"` 期间禁用过渡，切换完 `setTimeout` 移除（JS 片段见 §0）
- **思考中光环**：`animation:2s linear infinite` 的 conic-gradient 旋转环，`--halo-ring-width:1.5px`，
  且 `@media (prefers-reduced-motion:reduce){animation:none}` → `._8795c32`
- 打字/加载点：`animation:.9s linear infinite`（6px 圆点，`label-dimmed`）→ `._29ef3c7`
- 另一处 loading 点：`animation:1.5s linear infinite`（5px，brand 色）→ `.a510c7ce`

---

## 7. 组件度量

### 7.1 侧栏

| 项 | 值 | 证据 |
|---|---|---|
| 展开宽度 | **261px** | `:root{--sider-width:261px}` |
| 定位 | `position:fixed; top:0; bottom:0; z-index:1002` | `.dc04ec1d{…position:fixed;top:0;bottom:0}` |
| 收起态 | `transform:translateX(calc(-1 * var(--sider-width)))` | `.dc04ec1d.a02af2e6{transform:translateX(calc(-1 * var(--sider-width)))}` |
| 宽度绑定 | `width:var(--sider-width); max-width:var(--sider-width)` | `.a2f3d50e` |
| 底色 | `--dsw-specific-sidebar-fill`（浅 `#f9fafb` / 深 `#1b1b1c`） | 见 §1 |
| 导航项 | 字号 14px、`label-secondary`、`margin-left:8px` | `._9d8da05{…margin-left:8px;font-size:14px}` |
| 导航项内边距 | `padding:6px 2px 6px 6px` | `._2afd28d` |
| 底部合规链接 | `font-size:12px; line-height:20px; padding:0 12px` | `.ds-sider__policies-footer` |
| 会话行（搜索态） | `min-height:67px; border-radius:16px; gap:12px` | `._1e224f9` |

### 7.2 聊天输入区（桌面主输入框）

| 项 | 值 | 证据 |
|---|---|---|
| 容器 | `border-radius:24px`、`border:1px solid var(--dsw-alias-border-l2-darkmode-thin)`、`background:var(--dsw-specific-input-major)`、`overflow:hidden` | `._77cefa5{…border-radius:24px;…}` |
| 字号/行高 | `font-size:16px`、`--line-height:24px` | `._77cefa5{--line-height:24px;font-size:16px}` |
| **输入框最小高** | `calc(var(--line-height) * 2 + var(--input-padding-top))` = **24×2+12 = 60px**（推算） | `._77cefa5 ._27c9245{min-height:calc(var(--line-height) * 2 + var(--input-padding-top))}` |
| 窄屏(<440px) | `calc(24 * 1.25 + 12)` = **42px**（推算） | `@media not all and (min-width:440px){…min-height:calc(var(--line-height) * 1.25 + …)}` |
| 文本区内边距 | 上 12 / 左 16 / 右 12 | 同一条规则 |
| placeholder 色 | `--dsw-alias-label-caption` | `._77cefa5 ._27c9245::placeholder{color:var(--dsw-alias-label-caption)}` |
| caret 色 | `--dsw-alias-brand-text` | `caret-color:var(--dsw-alias-brand-text)` |
| 文本上下渐隐遮罩 | `linear-gradient(to bottom, transparent, var(--dsw-alias-bg-layer-2) 3.75%, … calc(100% - 3.75%), transparent)` | `._77cefa5 ._27c9245{-webkit-mask:…}` |
| 底部功能行 | `padding:12px`，右侧操作组 `margin-left:auto` | `._77cefa5 .ec4f5d61`、`.bf38813a` |

### 7.3 发送按钮

| 项 | 值 | 证据 / 说明 |
|---|---|---|
| 配色 | `background:var(--dsw-alias-button-primary-fill)`（浅 `#3964fe` / 深 `#5686fe`）、`color:var(--dsw-static-neutral-bluish-00)` | `._52c986b{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-static-neutral-bluish-00)}` |
| hover | `background:var(--dsw-alias-button-primary-hover)` | `._52c986b:not(.bd74640a):hover` |
| 禁用/空输入 | `opacity:.4`，且 hover 不换色 | `._52c986b.bd74640a{opacity:.4}` |
| 布局 | `flex-direction:column; margin-top:auto; flex-shrink:0` | 同规则 |
| 动效 | `transition:background .2s` | 同规则 |
| **直径** | **未观察到**——`._52c986b` 规则里没有 `width/height/border-radius` | 该 CSS module 只导出两个类（`j:"_52c986b", r:"bd74640a"`），尺寸由父级/内联决定 |
| 近邻可参考尺寸 | 圆形按钮 **36×36 / radius 28px**；图标按钮 **28×28 / radius 28px**；正圆头像 **32×32** | `.a2a24578{width:36px;height:36px;border-radius:28px}`、`._938281a{width:28px;min-width:28px;height:28px;min-height:28px;border-radius:28px}` |
| 图标本体 | `svg` 尺寸被强制 `20px` | `.ds-icon-button{width:20px!important;min-width:20px!important;height:20px!important;min-height:20px!important}` |

> 结论：官方发送按钮是**品牌色实心、圆角胶囊/正圆、20px 图标、空输入 40% 透明**。
> 若你要一个确定值：用 **36px 直径 + 20px 图标**（与 `.a2a24578` 一致的量级）。

### 7.4 消息

| 项 | 值 | 证据 |
|---|---|---|
| 列表最大宽（≥1024px） | **840px** | `:root{--message-list-max-width:840px}` |
| 列表最大宽（768–1023px） | **712px** | `@media not all and (min-width:1024px){:root{--message-list-max-width:712px}}` |
| 列表左右留白 | 44px / 36px | `--message-list-padding-horizontal` |
| 用户气泡 | `border-radius:22px`、`padding:10px 16px`、`font-size:16px`、`line-height:24px`、`background:var(--dsw-specific-bubble)`、`white-space:pre-wrap`、`word-break:break-word` | `.fbb737a4{…border-radius:22px;max-width:calc(100% - 88px);padding:10px 16px;font-size:16px;line-height:24px}` |
| **用户气泡最大宽** | `calc(100% - 88px)` | 同上 |
| 气泡右下角光晕 | `radial-gradient(140px 64px at right 4px bottom 0, var(--dsw-specific-bubble) 0%, … 38%, …)` + `border-bottom-right-radius:22px` | `.d077096d` |
| 助手回答 | 无气泡，纯 markdown 正文 `16px/28px` | `--dsw-font-markdown-base:16px/28px` |
| 分页/虚拟列表 | 默认隐藏滚动条 | `.ds-virtual-list:not(…--show-scrollbar){scrollbar-width:none}` |

### 7.5 头像

| 尺寸 | 用途证据 |
|---|---|
| **32×32**，`border-radius:50%`，`overflow:hidden`，`background:var(--dsw-alias-bg-skeleton)`，内含 `font-size:16px;font-weight:500` 的文字首字母 | `.ede5bc47{cursor:pointer;width:32px;height:32px;…border-radius:50%;…font-size:16px;font-weight:500}`，同 module 另有 `.fdf01f38{object-fit:cover;border-radius:50%;width:100%;height:100%;min-height:32px}`（头像图片） |
| 40×40 圆形（带 1px inset 描边） | `._0bd7d0b{width:40px;height:40px;border-radius:50%}`、`.d47de25d{width:40px;height:40px;box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2)}` |
| 20×20 角标头像（叠在 40px 上，`top:22px;left:26px`，带 1px 描边环） | `._3dda4ec` |
| 18×18 极小（搜索结果站点图标） | `.fc7d1f08`、`.b669c697`（18×18）、`._8e95474`（16×16 带双环） |
| 10×10（引用角标） | `.ds-markdown-cite-brand-icon` |

### 7.6 代码块

| 项 | 值 | 证据 |
|---|---|---|
| 容器圆角 | `12px` | `--dsl-code-block-border-radius:12px` |
| 容器底色 | `--dsw-alias-markdown-code-block`（浅 `#f9fafb` / 深 `#1b1b1c`） | `.md-code-block{background:var(--dsw-alias-markdown-code-block)}` |
| 顶栏底色 | `--dsw-alias-markdown-code-block-banner`（浅 `#f9fafb` / 深 `#2c2c2e`） | `--dsl-code-block-banner-background-color` |
| 顶栏内边距 | `9px 14px` | `.md-code-block-banner{padding:9px 14px}` |
| 顶栏字体 | `13px/20px` | `--dsl-code-block-banner-font:var(--dsw-font-xs-13)` |
| **顶栏高度** | **38px**（推算：9+20+9） | 同上两条 |
| 顶栏吸顶 | `position:sticky; top:0`，`top` 偏移量 `--code-block-sticky-top:12px` | `.md-code-block-banner-wrap{position:sticky;top:0}`、`:root{--code-block-sticky-top:12px}` |
| 内容区 | `padding:16px`、`font:13px/22px 代码栈`、`white-space:pre-wrap`、`word-break:break-all` | `.md-code-block>pre{font:var(--dsl-code-block-content-font);padding:16px;…}` |
| 底栏 | `padding:9px 14px`，右下圆角 12px，`justify-content:flex-end` | `.md-code-block-footer` |
| 块间距 | `margin-bottom:11px` | `.md-code-block:not(:last-child){margin-bottom:11px}` |
| 行内代码 | `14px/22px`，底 `--dsw-alias-markdown-inline-code` | `--dsw-font-markdown-code`、`--dsw-alias-markdown-inline-code` |
| 高亮主题 | 亮色 One Light（`#383a42` 底 `#fafafa`）/ 暗色 One Dark（`#e3eaf2` 底 `#111b27`） | `.md-code-block.md-code-block-light`、`.md-code-block.md-code-block-dark` |

### 7.7 其他组件默认值（`--dsl-*`，可直接用）

| 组件 | 关键值 |
|---|---|
| 按钮 | 高 `--ds-control-height-(s/m/l)` = 32/36/40，圆角 **8px**（默认态）或 `4096px`/`50%`，min-width `58px`/`72px`，padding `0 10px`/`0 14px`，字重 400，禁用 `opacity:.45` |
| 输入框 | 高 32/36/40/44，圆角 10px（另一变体 8 / 22 / 4096），padding `0 10px` / `0 14px`，字体 14/25；聚焦边框 `brand-primary`；错误边框 `state-error-primary` + 底 `interactive-bg-hover-danger`；禁用 `.45`；有边框时用 `inset 0 0 0 1px` 描边而非 border |
| Textarea | 圆角 10px，`padding:6px 10px`，`14px/25px` |
| 下拉菜单 | 圆角 12px，padding 4px，项圆角 8px、高 24px、padding `8px 10px`、字体 14px |
| Select 菜单 | 圆角 10px，padding 4px，项圆角 8px、高 28px、padding `8px 14px` |
| 模态框 | 圆角 **24px**，padding 上/下 22px、左/右 24px，标题 16px |
| Toast | 圆角 12px，padding `12px 18px`，字体 `14px/22px` |
| Tooltip | 圆角 8px 级，padding `4px 8px`（小）/ `6px 12px`，字体 12px，line-height 1.5 |
| 分段控件 | 容器圆角 10px padding 2px gap 3px，按钮圆角 8px padding `4px 14px`，字体 `12px/18px` |
| 单选组 | 按钮高 32px、圆角 8px、gap 12px、字体 14px |
| Checkbox | 尺寸级联 `--ds-control-height-*`，圆角 6px 或 50%，label gap 7px |
| 开关 | 高 16/18/24/28 |
| 焦点环 | `.ds-focus-ring`（`--on:1` 时才显示），各组件 `ring-color` 取 `brand-primary` |
| 登录页 | 输入框圆角 **28px**，主按钮高 **42px**、圆角 **4096px**（`--ds-auth-*`） |

---

## 8. 官方前端行为观察（来自 `main.07dbace284.js`）

> 全部为**静态 grep 命中**，只摘命令行与 1–2 行命中片段。
> 重要结论先摆：**官网不用 OpenAI 兼容接口，也不是 `deepseek-chat`/`deepseek-reasoner` 那套**；
> 思考内容是 SSE 里一个 `type:"THINK"` 的 fragment，**不存在 `reasoning_content` 字段**。

### 8.1 接口路径（`/api/v0/...`，共 46 条）

```bash
grep -o '/api/v0/[a-zA-Z0-9_/-]*' dsfrontend/raw/main.07dbace284.js | sort -u
```

命中（节选，按功能分组）：

- 对话：`/api/v0/chat/completion`、`/api/v0/chat/continue`、`/api/v0/chat/regenerate`、
  `/api/v0/chat/edit_message`、`/api/v0/chat/history_messages`、`/api/v0/chat/resume_stream`、
  `/api/v0/chat/stop_stream`、`/api/v0/chat/status`、`/api/v0/chat/message_feedback`、
  `/api/v0/chat/create_pow_challenge`
- 会话：`/api/v0/chat_session/create`、`fetch_page`、`update_title`、`delete`、`delete_all`、`batch_update_pinned`
- 文件：`/api/v0/file/upload_file`、`fetch_files`、`fork_file_task`
- 其他：`/api/v0/share/*`、`/api/v0/users/*`、`/api/v0/index/prepare|query`、`/api/v0/export_all`、
  `/api/v0/download_export_history`、`/api/v0/client/settings`、`/api/v0/telemetry`、`/api/v0/auth/ticket`、
  `/api/v0/chat/tts/voices`

> 注意 `create_pow_challenge` + 请求体里的 `challengeResponse`：官网有 **PoW 人机校验**，
> 纯 API Key 方式绕不开（App 侧不要试图复刻，这也是 BRIDGE.md 只走 `api.deepseek.com` 的原因之一）。

### 8.2 模型标识

```bash
grep -o '"deepseek-reasoner"' dsfrontend/raw/main.07dbace284.js | wc -l   # → 0
grep -o 'tJ=\[[^]]*\]' dsfrontend/raw/main.07dbace284.js
```

命中：`tJ=["default","expert","vision"]`

- `model_type` 只有 **"default" / "expert" / "vision"** 三个值（会话/请求体里都传这个）。
- **"deepseek-reasoner" 完全不存在**；`"deepseek-chat"` 只出现 1 次（`let I1="deepseek-chat"`，非请求路径）。
- 思考模式是**请求里的布尔开关** `thinking_enabled`，不是换模型：

```js
json:{chat_session_id:…,parent_message_id:…,model_type:e.request.modelType,prompt:…,
      ref_file_ids:…,thinking_enabled:e.request.thinkingEnabled,search_enabled:e.request.searchEnabled,
      source:…,action:…,preempt:…}
```

对应 UI 文案：`thinkingSwitch:"深度思考"`、`thinkingStop:"思考已停止"`。

### 8.3 SSE 帧格式

官网是**标准 SSE 文本流**（`event:` 行 + `data:` 行 + 空行分帧），由 XHR `onDownloadProgress` 增量喂给解析器
（不是 `fetch().body.getReader()`——`getReader` 在 main.js 中命中 0 次）：

```bash
grep -o '.\{0,80\}startsWith("event:.\{0,120\}' dsfrontend/raw/main.07dbace284.js
```

命中（原文一行）：

```js
e.startsWith("event:")?u=e.slice(6).trim():e.startsWith("data:")?h=e.slice(5).trim():""===e&&m()
```

要点：

- 解析器按 `\n` 切行，遇到**空行**才 flush 一帧（`m()`）。
- 非流式响应会被检测并上报：`content-type` 不含 `text/event-stream` → 打点 `SSENetNotStreamResponse`，文案「SSE请求响应不是流式」。
- **事件名枚举**（`NewSSEEventName`）：

```bash
grep -o 'NewSSEEventName||(a.NewSSEEventName={})[^;]*' dsfrontend/raw/main.07dbace284.js
```

命中：`ready` / `delta` / `toast` / `title` / `finish` / `close` / `hint` / `updateSession` /
`updateParentMessage` / `updateFile`

- `ready` 的 data 解析出：`response_message_id`、`request_message_id`、`model_type`。
- `delta` 的 data 是**路径增量补丁**，不是纯文本：

```js
// 事件负载形如 {p:"response/fragments/0/content", o:"APPEND", v:"文本"}
/^response\/fragments\/(?:-1|0|[1-9]\d*)\/content$/.test(s.path)
```

  → 文本块位置在 `response/fragments/{i}/content`；相邻的 `APPEND` 会被合并（`mergeTextAppends`）。
- `close` 的 `close_reason` ∈ **`invalid_query` / `timeout` / `error` / `success`**（历史流解析处同名枚举）。
- 心跳/超时（`SSENetRequestDisconnect`）：ping 间隔取响应头（`ER` 常量）`1000*Number(headers[ER])`，
  缺省 `10000ms`，`checkInterval:1000`；另有 **ready 60s 超时**：

```js
message:"流式接口60秒内未收到ready事件，自动中断"     // 打点 SSEReadyTimeout
message:"流式接口长时间未更新数据，自动中断"          // 打点 SSENetRequestDisconnect
```

### 8.4 reasoning 字段名（关键差异）

```bash
grep -c 'reasoning_content' dsfrontend/raw/main.07dbace284.js   # → 0
grep -c 'thinking_content'  dsfrontend/raw/main.07dbace284.js   # → 0
grep -o '"THINK"' dsfrontend/raw/main.07dbace284.js | wc -l     # → 7
```

- **没有** `reasoning_content` / `thinking_content` 字段。官网把"思考"建模成消息里的一个 **fragment**：
  `fragments[i].type === "THINK"`，其余可见类型：`RESPONSE`、`TOOL_SEARCH`、`TOOL_OPEN`、`TOOL_FIND`、
  `SEARCH`、`TIP`（见 `"RESPONSE"===e.type`、`"THINK"===o.type`、`switch(a.type){case"THINK":…case"TOOL_SEARCH":…}`）。
- 消息级布尔：`thinkingEnabled`（来自接口字段 `thinking_enabled`）；搜索同理 `search_enabled`/`searchEnabled`/
  `search_triggered`。
- 思考耗时与折叠：`elapsedSecs` 字段 + `messageThinkDuration`/`messageThinkDurationPlural` 文案。

> **对本 App 的意义**：`docs/BRIDGE.md` 规定的事件 `{"type":"reasoning","content":...}` 是 app 自定的抽象，
> 与官网协议不同层——Kotlin 侧解析 `api.deepseek.com` 的 `deepseek-reasoner`（`reasoning_content`）没问题，
> 但如果哪天要桥接官网 WebView 的流，必须按上面的 `response/fragments/{i}/content` + `type:"THINK"` 来解。

### 8.5 消息状态与错误文案

消息状态枚举（`MessageStatus`）：

```bash
grep -o 'MessageStatus||(d.MessageStatus={})[^;]*' dsfrontend/raw/main.07dbace284.js
```

命中：`FINISHED` / `WIP` / `INCOMPLETE` / `CONTENT_FILTER` / `CONTEXT_LENGTH_EXCEEDED` / `TIMEOUT`
（生成态另有 `INITIALIZING` / `AWAITING_FIRST_CHANGE` / `GENERATING`）

中文 Toast 文案（zh_CN 字典，可直接借用）：

| key | 文案 |
|---|---|
| `completionServerBusyToast` | 服务器繁忙，请稍后再试 |
| `completionServerErrorToast` | 当前服务异常，请稍后再试 |
| `completionServerErrorHint` | 服务器暂时不可用 |
| `requestTooFrequentToast` / `ipAccessRestrictedToast` | 请求过于频繁，请稍后再试 |
| `commonNetworkErrorToast` | 网络异常，请检查你的网络状况 |
| `completionNetworkErrorToast` | 消息未能发送，请检查网络 |
| `completionWipNetworkErrorToast` | 网络异常，请稍后重试 |
| `completionPromptTooLongToast` | 你输入的信息过长，请调整后重试 |
| `commonInvalidTokenToast` | 登录信息已失效，请重新登录 |
| `regenerateQuotaExceededToast` | 重新生成次数超过限制 |
| `searchLimit` | 搜索过于频繁，请稍后再试 |
| `chatInputStopButtonTooltip` | 停止生成 |
| `chatInputPlaceholderChat` | `给 DeepSeek 发送消息 `（**尾部有一个空格**） |

其余相关键：`systemServiceException:"系统服务异常"`、`t:"连续访问次数过多，请休息一会儿"`、
`regenerateNotAvailable:"该消息不支持重新生成"`、`resumeFail:"消息加载失败"`。

### 8.6 前端形态提示

- `06b59547.html` 里的 `<meta name="commit-id" content="eec5cf91">`、description 明确是
  "Chat with DeepSeek AI …｜深度求索（DeepSeek）助力编程代码开发…"，`og:url=https://chat.deepseek.com`。
- HTML 里种了 `localStorage.__ds_remote_feature_store`（schemaVersion 2）做**远程特性开关**，
  键名如 `volcengine_enabled`，取值 `"true"/"false"`。
- 主题切换实现见 §0（`body.dataset.dsDarkTheme` + `dark`/`light` class + 临时 `change-theme`）。

---

## 9. 遗留问题 / 未观察到

1. **发送按钮的确定直径**未观察到（官方 CSS 该 class 只定义配色与布局）。已给出 36×36/28px 圆角的近邻证据。
2. **间距 token 不存在**（没有 `--space-*`），只能从字面量众数归纳 §4 的阶梯。
3. `"quote-cjk-patch"` 私有字体文件未获取（`@font-face` 声明不在本 CSS 内，推测在另一份 CSS/内联），
   App 侧直接用系统字体 + Inter 即可。
4. 深色主题下 `--dsw-shadow-*` **未覆盖**，但输入框的聚焦阴影被显式 `box-shadow:none` 关掉；
   是否所有浮层在深色都不投影，未逐一验证。
5. `--ds-control-height-l` 在不同组件块里出现 `40px` 与 `48px` 两个值（分块覆盖），按用途择一。
6. 官方的 PoW（`/api/v0/chat/create_pow_challenge` + `challengeResponse` 头）具体算法**未反推**，
   只确认真实存在；本 App 走 API 模式不需要它。
