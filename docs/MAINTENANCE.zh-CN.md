# DeepHub 开发维护手册

**基线：2026-11-30 · 1.1.7 / versionCode 9**

本文件是后续开发的入口。先恢复已验证的资产，再修改功能；禁止重新生成签名密钥、用旧版本冒充最新版本或仅凭构建成功宣布发布成功。

## 1. 项目与当前状态

- 仓库：https://github.com/jonhate/DeepHub （公开，main 分支）。
- 当前功能基线提交：`824e8a61b9893d424f0ee9d1d7d4114bedf961b1`。
- Android 包名：`com.ds.mobilechat`；版本名 `1.1.6`；versionCode `8`。
- 最新签名 APK 已构建，原密钥签名；历史记录、多供应商、用量与成本、收藏夹、导入导出等原功能保留。
- 完整原始 Android Gradle 工程尚未找回。现有方式是基于历史 APK 的可复现增量补丁；不是完整原生工程。不得重新造一个不兼容客户端冒充更新。
- 原 APK 的实际运行网页位于 `assets/demo/`，主代码 `static/js/main.4fc5bb07.js`，样式 `static/css/main.27198ffe.css`；保留原生 DEX 和资源。
- GitHub Releases 截至本次记录尚未发布；1.1.6 仍需真机覆盖安装、真实 API 和在线更新验收，不能当作已正式发布。

## 2. 版本和恢复资产

| 版本 | versionCode | 文件名 | 作用 |
|---|---:|---|---|
| 1.1.4 | 6 | `deephub-install-compatible.apk` | 旧签名构建基线；必须保存 |
| 1.1.5 | 7 | `deephub-1.1.5-preview.apk` | 摘要和更新功能；1.1.6 构建基线 |
| 1.1.6 | 8 | `deephub-1.1.6.apk` | 当前最新签名包 |

三者均存在于 ChatGPT 文件库。另保存 `deephub-1.1.5-patch-source.zip`、`deephub-1.1.6-settings-patch.zip` 和 `deephub-1.1.6-ui-source.zip`；在新会话中按准确文件名检索或从文件库恢复，不能假定旧会话 sandbox 路径永远有效。私人恢复说明中有具体文件 ID。公开 GitHub 目前保存补丁代码，不包含原 APK、签名私钥或完整 Gradle 工程。

### APK SHA-256（2026-11-30 已重新计算）

```
c34f3b17adc0077d9819c8ad4328b809e7164ee0c719304a333e509621655a84  deephub-install-compatible.apk
af827abd8ae0216d9127224c418b05b7f67017036a7252cdcf43eab374036e75  deephub-1.1.5-preview.apk
a2c5a2c972674877bdee5072a9654ded5d84f1885f8d0e46d5722f98421992ec  deephub-1.1.6.apk
```

## 3. 签名连续性（最高优先级）

原签名文件：`deephub-private-signing-key.p12`，PKCS12，别名 `deephub`。从私人密码库或独立私密恢复说明取得密码，不得将密码或密钥提交 GitHub、写进脚本、日志或公开文档。每次签名前从真实文件恢复，并用 keytool 确认别名及证书。

证书 SHA-256：`c8f05e3589c4adc151c8e5c61316d6791a86d1f8ddfe047b7815f97e57f9cff3`。

本次实际解锁 PKCS12 成功；三个 APK ZIP 完整性检查通过，V1 证书均与原密钥证书匹配。此前 1.1.6 构建记录还报告 V2/V3 签名验证通过；发布前仍需 Android SDK 官方 apksigner 和真机验证。

**禁止事项**：重新生成密钥；更改包名；降低 versionCode；要求用户卸载旧版；向公开仓库上传 `.p12`、`.jks`、密码、客户对话、API Key。密钥至少保存在两个独立受保护位置，密码与密钥分开保管。发现密钥泄露应停止发布并评估风险，不擅自轮换导致旧用户无法更新。

## 4. 源码地图

| 文件 | 用途 |
|---|---|
| `context.js` / `test-context.cjs` | 自动摘要、预算、缓存与失效、12 项测试 |
| `update.js` / `test-update.cjs` | 正式 Release 检查、下载/稍后/跳过、8 项测试 |
| `patch.py` | 从 1.1.4 构建 1.1.5 的无签名 APK |
| `patch-settings.py` / `settings-nav.css` / `test-settings-nav.py` | 从 1.1.5 构建 1.1.6；设置四个入口固定；7 种宽度测试 |
| `patch-ui.py` / `drawer-gesture.js` / `drawer.css` / `test-drawer.cjs` | 侧栏跟手、快速甩动、取消回弹；品牌 Deephub；收藏夹示例学习、伴侣、项目；6 项测试 |
| `sign.py` | 使用原 PKCS12 签名并比对旧包证书 |
| `test-browser.py` | 1.1.5 浏览器集成测试，之前受浏览器访问策略拦截 |

## 5. 恢复和构建 1.1.6

在本地或受控 CI 环境执行。依赖：Python 3（cryptography）、JDK（keytool/jarsigner）、Node.js 22+；布局测试另需 Playwright/Chromium，生产验证需 Android SDK Build Tools。仓库默认路径为脚本所在目录，环境变量应指向真实文件。以下为 Bash 示例，密码交互输入，不写入历史命令。

```bash
git clone https://github.com/jonhate/DeepHub.git
cd DeepHub
export DH_BASE_APK=/absolute/path/deephub-1.1.5-preview.apk
export DH_KEYSTORE=/absolute/private/path/deephub-private-signing-key.p12
export DH_OUTPUT_APK=/absolute/output/deephub-1.1.6.apk
read -rsp 'Signing password: ' DH_SIGN_PASS; echo
export DH_SIGN_PASS
keytool -list -keystore "$DH_KEYSTORE" -storetype PKCS12 -storepass:env DH_SIGN_PASS
node test-context.cjs
node test-update.cjs
node test-drawer.cjs
python patch-settings.py
python patch-ui.py
node --check patched-main.js
python test-settings-nav.py
python sign.py
jarsigner -verify "$DH_OUTPUT_APK"
apksigner verify --verbose --print-certs "$DH_OUTPUT_APK"
sha256sum "$DH_OUTPUT_APK"
unset DH_SIGN_PASS
```

以上流程按实际源码整理；本次未重新完整运行构建命令。签名脚本原默认输出文件名为 1.1.5，因此必须显式设置 `DH_OUTPUT_APK`，以免覆盖旧包。`patch-settings.py` 对基线版本有硬性断言，不可直接拿 1.1.6 再执行；下一版需新建针对 1.1.6 的增量脚本。若无 1.1.5，可先用 1.1.4 + `patch.py` 和 `sign.py` 重建，显式设置各版本输出名。重新签名的文件字节可能因签名时间/ZIP 元数据而不同，不能要求它与原归档 APK 哈希相等；必须保证功能、包名、版本与证书正确。

## 6. 功能设计和已知边界

- 自动摘要：完整原始聊天不删除；预算以保守 UTF-8 字节估算而非精确 tokenizer。默认 native 160000 / compatible 24000，可调。首次摘要需用户同意额外 API 用量，当前供应商计费；按会话及历史前缀缓存，分支修改使缓存失效。附件、工具消息及超大当前消息保守跳过，不承诺所有超限场景可恢复。真实超长 API 验收尚未完成。
- 更新：启动约 5 秒自动查询 `https://api.github.com/repos/jonhate/DeepHub/releases/latest`；设置中手动检查。仅识别较新的正式 semver Release，忽略 prerelease。资产名称须匹配 `deephub-*.apk` 或 `deephub_*.apk`，地址须在指定仓库 releases/download 下。下载需要用户选择；由 Android 安装器确认，不是静默安装。旧于 1.1.5 的版本需手动升级一次。GitHub 在部分网络下可能不可达。
- 侧栏：拖动使用 requestAnimationFrame 与 translate3d；支持快速滑动、短滑取消、竖向滚动及输入控件排除。真实设备帧率和触感未验收。
- 设置：四类入口固定（供应商、用量统计、通用设置、数据管理），普通手机四等分，极窄屏两行两列；内容独立滚动。

## 7. 发布和验收

1. 备份客户数据，在自己的测试手机上覆盖安装 1.1.6，不卸载原版。核对会话、收藏夹、供应商配置、统计、导入导出。
2. 使用测试 API 验证短对话和长对话真实续聊、摘要计费、摘要失败保留原文；测试原生与兼容供应商。
3. 核对设置布局、侧栏体验和软件版本；用官方 apksigner 检查证书，确保 versionCode 递增。
4. 真机通过后在 https://github.com/jonhate/DeepHub/releases/new 创建 `v1.1.6` 正式 Release，附件 `deephub-1.1.6.apk`，附变更记录、SHA-256。未验收时只发布 prerelease（客户端不会自动提示）。当前 GitHub 连接器未提供二进制 Release 上传能力，需通过有权限的 GitHub 网页或 CLI 执行。
5. 用 1.1.5 客户端实际检查较新正式 Release，验证弹窗、跳过/稍后/下载和覆盖安装。1.1.6 不会提醒安装同版本；以后每次升级同时提高 versionName、versionCode 和更新模块版本。

## 8. 验收记录与后续维护规则

2026-11-30 本次重新运行：摘要 12/12、更新 8/8、侧栏 6/6（合计 26/26）；APK ZIP 与三版 V1 证书一致性复验通过。此前记录：7 种宽度布局测试通过，合计 33 项；本次未重新运行布局及完整构建，不能当成新的复验结果。未完成：真机覆盖安装、真实 API、正式 Release 和在线更新闭环。

每次开发后必须更新本手册：记录新版本/版本号、源代码提交、APK 文件名与 SHA-256、签名证书指纹、已执行测试及未验证事项。源代码进入 GitHub；签名资料留在私人密码库。原 APK、补丁、签名 APK 作为不可变基线保留。长期优先恢复可维护的原生工程和标准 Android SDK 构建签名流程，避免无限叠加混淆代码补丁。

## 9. 当前开发基线：1.1.7（2026-11-30）

新版 APK 为 `deephub-1.1.7.apk`，versionCode 9，包名不变，原证书签名。SHA-256：`b5dc435f6d13c02f77e3701313bfcf2344be81b64bbd721203c362ef134303f2`。以上第 1–8 节的 1.1.6 记录作为历史构建基线保存。

新增 `drawer-bidirectional.js`、`drawer-bidirectional.css`、`patch-drawer.py`、`test-drawer-bidirectional.cjs`、`test-drawer-browser.py`。以 1.1.6 签名 APK 为基线，执行：

1. 设置 DH_BASE_APK 指向原 1.1.6 APK，DH_OUTPUT_APK 指向 1.1.7，DH_KEYSTORE 和 DH_SIGN_PASS 仍使用原私密恢复资料。
2. `python patch-drawer.py`、`node --check patched-main.js`、`node test-drawer-bidirectional.cjs`、`python sign.py`。
3. 用 1.1.7 APK 运行浏览器测试与设置布局测试；原摘要、更新测试保持不变。
4. 复验：手势逻辑 18/18、摘要 12/12、更新 8/8、设置布局 7/7、Chromium 手势/CSS 集成模拟 3/3。ZIP 和本地 V1/V2/V3 签名验证通过。签名证书与历史版本一致。未进行 Android 真机或官方 apksigner 复验。

双向手势使用原侧栏状态管理，增加左滑关闭、速度与距离判断、中途反向恢复、短滑回弹、遮罩透明度动画、防误触及纵向滚动保护。仅修改五项 APK 内容（主 JS、主 CSS、HTML、更新模块版本和 Manifest），其余资产不变。正式 Release 仍待发布和真机验收。
