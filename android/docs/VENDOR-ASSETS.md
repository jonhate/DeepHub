# vendor/ 静态资产说明（官方前端复刻用）

更新：2026-11-24 16:42
来源：`https://fe-static.deepseek.com/chat/`（官方 Web 前端生产静态域）
完整抓取清单与 HTTP 状态见 `C:/Users/26357/Desktop/bridage/dsfrontend/ASSETS-INDEX.md`
本文件只记录**放进了 App 前端 vendor 目录**的那部分资产。其他 JS 库（marked / purify / katex / highlight）见同目录 `VENDOR.md`。

## 1. 放入的资产

### vendor/fonts/ —— Inter 官方 Web 字体（8 个 woff2，237,344 字节）

| 文件 | 字重 / 样式 | 字节 |
|---|---|---:|
| `Inter-Regular-subset.25cc0f0e93.woff2` | 400 normal | 28,068 |
| `Inter-Italic-subset.6ef50f50b3.woff2` | 400 italic | 30,136 |
| `Inter-Medium-subset.43ff37cb99.woff2` | 500 normal | 28,632 |
| `Inter-MediumItalic-subset.5807005fae.woff2` | 500 italic | 31,056 |
| `Inter-SemiBold-subset.325ed64dc1.woff2` | 600 normal | 28,776 |
| `Inter-SemiBoldItalic-subset.20e1ffb41e.woff2` | 600 italic | 31,084 |
| `Inter-Bold-subset.6168b62b39.woff2` | 700 normal | 28,604 |
| `Inter-BoldItalic-subset.45759cfd7e.woff2` | 700 italic | 30,988 |

官方 CSS 中 `font-family: Inter`，`font-display: swap`，**只提供 woff2**，且是 subset（unicode-range 覆盖拉丁区 U+0/U+20-7E/U+A0-FF/U+2000-20FF 等），**不含中文字形**——中文继续走系统字体回退，与官方线上行为一致。

接入片段（路径相对于 `www/`）：

```css
@font-face{font-family:Inter;font-display:swap;font-style:normal;font-weight:400;
  src:url(vendor/fonts/Inter-Regular-subset.25cc0f0e93.woff2) format("woff2");
  unicode-range:U+0,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-200B,U+2010-2027,U+202F-2055,U+2057,U+205F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+FEFF}
/* 其余 7 条同理，仅换文件名 / font-style / font-weight */
```

与既有 KaTeX 字体（`KaTeX_*.woff2`）文件名不冲突，可共存。

### vendor/img/ —— 品牌与占位图（3 个，26,004 字节）

| 文件 | 原名 | 字节 | 用途 |
|---|---|---:|---|
| `fallback-whale-light.png` | `static/fallbackWhale.3b8b290cc6.png` | 11,793 | 浅色主题空会话 / 消息兜底占位插画 |
| `fallback-whale-dark.png` | `static/fallbackWhaleDark.90a7a060d7.png` | 11,569 | 深色主题同款占位插画 |
| `favicon.svg` | `favicon.svg` | 3,642 | 站点 / 标题栏图标（矢量鲸鱼标） |

### 已存在、未重复放入

- `vendor/deepseek-logo.svg` 与官方 `static/web-logo.svg` **字节完全相同**（md5 `80e0880a…`，9,983 字节），不需要再放一份。
- 注意该 SVG 的填充色是**硬编码** `#3964FE`（鲸鱼）+ `fill="white"`（"DeepSeek" 字），即原生适配深色底；浅色背景上白色字会不可见，需要时请复制一份并把 `fill="white"` 改成 `#0f1115`（或 `currentColor`）。

## 2. 未放入但可用的资产

留在 `C:/Users/26357/Desktop/bridage/dsfrontend/raw/assets/`，按需再复制：

- `icon-180/192/512.png`、`manifest.json`：PWA 图标与清单，打包 App 用不太需要。
- `static/web-error-logo-light.89842be665.png` / `-dark.7c806d753d.png`：错误页 logo（各约 5.9 KB），做离线/网络异常页时有用。
- `static/qrcode.9cc32b1ee3.svg`（95 KB）：登录页扫码框装饰图形，**不是动态二维码**，仅作视觉元素。

## 3. 品牌主色（复刻配色依据）

取自官方 CSS 变量（`main.4837ae20dc.css`）：

| 变量 | 值 | 用途 |
|---|---|---|
| `--dsw-static-deepseek-500` | `#3964fe` | 品牌主色 / 主按钮填充 |
| `--dsw-static-deepseek-450` | `#5686fe` | 主按钮 hover |
| `--dsw-static-deepseek-400` | `#679efe` | 主按钮 disabled/dimmed |
| `--dsw-static-deepseek-100` | `#e4edfd` | 选中/浅色高亮 |
| `--dsw-static-deepseek-75` | `#e5f0ff` | 浅底强调 / 幽灵按钮底 |
| `--dsw-static-deepseek-200` | `#d3e2ff` | 进度条 / 次级浅底 |
| `--dsw-static-deepseek-50` | `#edf3fe` | 最浅品牌底 |
| `--dsw-static-neutral-bluish-1000` | `#0f1115` | 正文主文字（浅色主题） |
| `--dsw-static-neutral-bluish-950` | `#151517` | 深色主题页面底 |

## 4. License / 使用限制提示

> **这些字体与图片是 DeepSeek 官方 Web 站点的生产资产，版权归 DeepSeek 所有，未附带任何开源许可声明。**

- 仅用于本项目**本地 UI 复刻 / 内部对照**：把官方观感还原到自研 App 前端里。
- **不要**再分发、上传到公开 CDN、随 App 发布到应用商店，或用于任何商业用途——那需要一个明确的授权。
- Inter 字体本身是 SIL Open Font License 1.1（rsms.me/inter），理论上可自由使用；但**本目录中的文件是官方裁剪过的 subset 构建**，且未随附 OFL 许可文本，故按上面的限制对待为妥。若将来要正式分发，正确做法是自行从上游下载完整 Inter 并附上 OFL。
- 鲸鱼插画 / logo / favicon 属品牌识别资产，**不可**用于自研产品的品牌标识，只能作为复刻过程中的视觉参照。

## 5. 校验

```bash
# 与线上逐字节一致（抓取时全部 HTTP 200）
cd C:/Users/26357/Desktop/bridage/deepseek-mobile/app/src/main/assets/www/vendor
md5sum fonts/Inter-*.woff2 img/*.png img/favicon.svg
ls -l fonts/Inter-*.woff2 | awk '{s+=$5} END{print "Inter 字体合计",s,"字节"}'
```

合计放入 **11 个文件 / 264,348 字节（约 258 KiB）**：8 个字体 + 2 张鲸鱼图 + 1 个 favicon。
