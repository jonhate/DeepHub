# 现状与技术架构
## 已核对的现状
Android 包 com.ds.mobilechat，原 APK 的 WebView assets/demo 运行层 + 原生 DEX。仓库为补丁式工程，包含 context.js、update.js、UI 补丁、输出预算修复和测试。1.2.2 签名 APK 与 release.json 已归档；不能仅凭此证明源码可重建。历史 README 与维护手册部分版本信息较旧。
## 发布
publish-apk.yml 校验 SHA256、包名、版本与原签名证书后发布。mirror-apk.yml 和 release-tools/ 实现国内镜像候选方案；真实 COS 部署待 #1。不要覆盖已有发布包。
## 演进建议
- 先恢复精确 1.2.2 源码、输入资产及构建步骤（#2），再讨论框架迁移。
- 独立模型适配、统一会话数据结构、原文存储与派生摘要分离；上下文预算由具体供应商能力决定。
- 分批恢复、缓存、取消和错误处理可独立测试；未来检索/记忆作为可替换模块。
- 稳定数据迁移、原签名延续；私钥及密码不进入公开仓库，客户数据与 API Key 不进入日志和样例。
参见 MAINTENANCE.zh-CN.md、RELEASE-1.2.2.md；本文件是架构现状与方向，不声称重构已完成。
