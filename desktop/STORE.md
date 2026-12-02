# GGIP 发行与 Microsoft Store 上架

## 发行渠道

| 渠道 | 内容 | 签名 |
|---|---|---|
| Microsoft Store（主推） | MSIX，商店自动更新 | 商店签名，无 SmartScreen 警告 |
| GitHub Release | `GGIP_<版本>_x64-setup.exe`（NSIS） | 未签名，首次运行会有 SmartScreen 提示 |
| GitHub Release | `GGIP-<版本>-source.zip`（源码，双击 `start.bat` 运行开发服务器版） | — |

README 的下载区先给商店链接，再给 GitHub Release 链接，并说明 SmartScreen 提示的处理（「更多信息 → 仍要运行」）。
装过商店版的用户也可以用 `winget install <商店 ID> -s msstore` 安装（商店 ID 是 9 开头的 12 位产品 ID）。

### 为什么商店走 MSIX，不交 NSIS 安装包

商店接受 EXE/MSI，但要求安装包自己用受 Microsoft 信任的 CA 证书签名，商店不会代签；MSIX 则由商店重新签名，不需要证书。
所以 NSIS 安装包只放 GitHub。

### 能不能把商店签名后的 MSIX 下载下来放到 GitHub？

不建议。2026-11 查证时没有找到 Partner Center 为普通应用提供「下载商店签名包、自行分发」的官方途径；
微软文档对商店外分发（侧载、直接下载）的要求是用自己的代码签名证书签名。即便拿到签名包，自行分发也可能违反商店协议。想避开 SmartScreen 又不走商店，只能买证书或申请 SignPath。
GitHub 页面直接链到商店即可，效果相同且能自动更新。

提交时要填的文案、年龄分级答案、截图清单、给认证人员的说明见 [`docs/release/microsoft-store-listing.md`](../docs/release/microsoft-store-listing.md)。

## 相关文件

- `desktop/msix/AppxManifest.template.xml`：MSIX 清单模板（`runFullTrust`：外壳要启动内置 Python 后端）
- `desktop/msix/Assets/`：商店图标（由 `src-tauri/icons/icon.png` 缩放生成）
- `desktop/scripts/build-msix.ps1`：把 `build.ps1` 的产物打成 MSIX
- `.github/workflows/release.yml`：推 `v*` 标签 → 构建 → GitHub Release（草稿）→ 提交商店
- `start.bat`：源码包一键启动（调用 `start.ps1`，首次自动装依赖）

## 当前状态（2026-11-28）

- 已注册个人开发者账号，已保留应用名 **GGIP**（须在 2027-02-28 前提交，否则名字被收回）
- 商店 ID `9N6HH77N1RQT`；产品标识已写入 GitHub Variables（MSIX_IDENTITY_NAME / MSIX_PUBLISHER / MSIX_PUBLISHER_DISPLAY_NAME / MSIX_DISPLAY_NAME）
- 待办：第 4 步起（生成 MSIX → 第一次手动提交 → Entra 凭据 → MSSTORE_PRODUCT_ID）

## 一次性设置（顺序很重要）

1. **注册开发者账号**（个人，免费）：从 <https://storedeveloper.microsoft.com> 的 “Get started for free” 进入，选 Individual developer；必须用个人 Microsoft 账户。从其他入口进入可能走到收费的旧流程。
2. **保留应用名**：Partner Center → 应用和游戏 → 新建产品 → MSIX 或 PWA 应用，保留名称（如 “GGIP” 被占用可用 “GGIP - Global Geospatial Intelligence Platform”）。
3. **抄产品标识**：产品 → 产品管理 → 产品标识，得到 `Package/Identity/Name`、`Package/Identity/Publisher`、`Package/Properties/PublisherDisplayName`、商店 ID。
   在 GitHub 仓库 Settings → Secrets and variables → Actions → **Variables** 新建：
   - `MSIX_IDENTITY_NAME` = Package/Identity/Name
   - `MSIX_PUBLISHER` = Package/Identity/Publisher（形如 `CN=XXXXXXXX-XXXX-...`）
   - `MSIX_PUBLISHER_DISPLAY_NAME` = PublisherDisplayName
   - `MSIX_DISPLAY_NAME` = 保留的应用名（必须完全一致）
   暂时**不要**建 `MSSTORE_PRODUCT_ID`（建了之后推标签就会自动提交商店，第一次提交必须手动）。
4. **生成第一版 MSIX**：Actions → release → Run workflow，填版本号（如 0.1.0），不勾「提交到 Microsoft Store」。
   完成后在该运行的 Artifacts 下载 `msix-0.1.0`；Release 页会出现一个草稿，检查后再发布。
5. **第一次提交（网页手动）**：Partner Center → 新建提交：
   - 定价与可用性：免费；市场：全部或按需
   - 属性：类别「导航与地图」或「工具」；隐私政策 URL（应用会联网并在本地保存用户填写的 API 密钥，必须提供）
   - 年龄分级：填 IARC 问卷（无用户间交流、无购买、会显示第三方新闻与事件信息）
   - 包：上传第 4 步下载的 `.msix`
   - 商店列表：中/英文描述、至少 1 张截图（≥1366×768）；网站 / 支持联系信息填 GitHub 项目页
     <https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform>（仓库公开后地址不变，现在就可以填）
   - 提交选项 → 认证说明：说明 `runFullTrust` 用途（启动内置的本地 Python 后端，只监听 127.0.0.1）、部分图层需要用户自备 API 密钥
6. **API 凭据（给 GitHub Actions 用）**：
   - Partner Center → 账户设置 → 租户：个人账户默认没有 Microsoft Entra 租户，选「新建」创建一个并关联
   - 账户设置 → 用户 → Microsoft Entra 应用程序 → 新建应用，角色选「管理员（Manager）」
   - 在该应用里「添加新密钥」，得到 Client ID 和 Client Secret（只显示一次）
   - 在 GitHub 仓库 **Secrets** 新建：`AZURE_AD_TENANT_ID`、`AZURE_AD_APPLICATION_CLIENT_ID`、`AZURE_AD_APPLICATION_SECRET`、`SELLER_ID`（账户设置 → 法律信息 → 卖家 ID）
   - 第一次提交通过认证后，再建 Variable `MSSTORE_PRODUCT_ID` = 商店 ID
7. 之后每次发版：`git tag v0.2.0 && git push origin v0.2.0`。流程会构建、建 Release 草稿，并把 MSIX 提交商店，商店审核（通常 1–3 个工作日）后推送给已安装的用户。

## 本地试 MSIX

```powershell
powershell -ExecutionPolicy Bypass -File desktop/scripts/build.ps1
powershell -ExecutionPolicy Bypass -File desktop/scripts/build-msix.ps1 -Version 0.1.0.0
```

不设 `MSIX_*` 变量时生成本地测试包。未签名的 MSIX 无法直接双击安装；开启「开发人员模式」后把 `desktop\build\msix-layout` **复制到仓库外**，再 `Add-AppxPackage -Register <目录>\AppxManifest.xml`，从开始菜单启动。
在仓库目录内注册会因为目录上其他沙箱的 ACL 导致 WebView2 创建失败（0x800700AA，应用一闪即退）。

## 注意

- MSIX 版本号是 `a.b.c.0`（商店要求第四段为 0），由标签 `va.b.c` 生成，必须单调递增。
- 私有仓库的 Actions 分钟数有限（Windows 运行器按 2 倍计），一次完整构建约 30–50 分钟。
- 上架前处理好数据源条款问题（见 `docs/` 开源发布准备报告：ACLED 等数据经 MCP 输出、部分信源仅限非商业用途）。
- 商店政策 10.2.x：应用描述不能夸大，截图须为真实界面；第三方地图/影像署名要在应用内可见（已有）。
