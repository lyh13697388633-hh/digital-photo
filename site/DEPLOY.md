# site/ 的托管方案（阿里云 OSS）

三页 + 安卓安装包放在同一个 OSS 桶，用已备案的子域 `help.fanyiframe.com` 对外。
Cloudflare Pages 那套是过渡期的历史，验收通过后删。

## 为什么从境外搬回境内

- 网站备案 2026-12-29 管局审核通过，备案号 `鄂ICP备2026078701号-2`。App 备案号是**另一个号** `-1A`，别混。
- 当初放境外是因为网站单预计排到 2027 年 3 月，App Store 审核等不到。那个前提已经不成立。
- 备案登记的接入商是阿里云，域名实际解析到 Cloudflare 属于接入信息不一致，核查时会被要求整改。

三页**不做 noindex**，允许被搜索收录（原 Pages 的 `X-Robots-Tag` 已从 `_headers` 摘掉）。

## 四条硬约束，每条都能让方案直接失败

| 约束 | 后果 |
|---|---|
| 2023-08-15 之后创建的 Bucket，用 OSS 默认公网域名或传输加速域名访问 `.apk` / `.ipa`，匿名和签名请求一律返回 400 `ApkDownloadForbidden` | **必须绑自定义域名，没有第二条路** |
| 2025-03-20 起新开通 OSS 的用户，用默认公网 Endpoint 调中国内地 Bucket 的数据类 API 被拒 `PublicEndpointForbidden` | 同上，默认域名连下载都不给用 |
| Bucket 在中国内地 → 绑定的域名必须已完成 ICP 备案（Bucket 在非中国内地则不需要） | 所以必须等网站备案下号 |
| 控制台新建 Bucket 默认「阻止公共访问」开启、只能建私有 | 不先关掉就设不成公共读，全部 403 |

另外：HTML 走 OSS 默认域名会被强制下载，必须「绑自定义域名 + `Content-Type: text/html; charset=utf-8`」才会渲染。

## 为什么不用 ECS 放 APK

ECS 是 99 元/年档，公网带宽约 3Mbps → 52.8MB 一个人要下约 2.4 分钟。
OSS 按量（外网流出忙时 ¥0.50/GB、闲时 ¥0.25/GB），一次下载约 ¥0.026，不占 ECS 带宽。

## 目标 URL

```
https://help.fanyiframe.com/               下载分流页（= index.html）
https://help.fanyiframe.com/privacy        隐私政策
https://help.fanyiframe.com/support        技术支持
https://help.fanyiframe.com/fanyi-1.0.0.apk
```

URL 一旦填进 App Store Connect 就不要再改，**换托管只改解析指向，路径保持不变**。
App 内只有 `AI-App/src/utils/constants.ts:24` 硬编码引用 `/privacy`。

## 要上传的文件（就这 4 个）

| 对象名 | 本地来源 | 必须手设 |
|---|---|---|
| `index.html` | `site/dl.html` 改名 | — |
| `privacy` | `site/privacy.html` 改名，**去掉 `.html`** | `Content-Type: text/html; charset=utf-8` |
| `support` | `site/support.html` 改名，**去掉 `.html`** | `Content-Type: text/html; charset=utf-8` |
| `fanyi-1.0.0.apk` | `AI-App/dist/fanyi-1.0.0.apk` | — |

**`DEPLOY.md` 和 `_headers` 都不上传。** `_headers` 是 Cloudflare Pages 专属约定，OSS 不认。

上传后必须核对 APK 大小 **= 52,819,541 字节**（SHA-256 `b8f8c3d06dda7c981cc804cb642cc8034c2992e3f6bbd92cdb72dd5840c32a5e`）。
这个包只打 `armeabi-v7a` + `arm64-v8a` 两套 ABI，比原四套版小 40%；签名指纹与旧包一致。

页面之间用**不带后缀**的相对链接（`./privacy`）。OSS 没有 Pages 那种干净 URL 自动跳转，写成 `./privacy.html` 会 404。

## 部署步骤

1. OSS 控制台开通。弹窗推的存储包 / 资源包 / 试用包**都不买**，按量付费即可。
2. 创建 Bucket：名称 `fanyi-help`（重名加数字）、地域 **华南1（深圳）**、其余全默认。
3. 进桶 → `权限控制` → `阻止公共访问` → **关闭**。
4. 同页 → `读写权限` → 改成**公共读**。
5. `数据管理` → `静态页面` → 默认首页 `index.html`、子目录首页**不开通**、404 页留空。
6. `Bucket 配置` → `域名管理` → 绑定域名 → 填 `help.fanyiframe.com`（不带 `https://`、不带末尾斜杠）。
   域名与 OSS 同账号会自动检测通过，**不用做 TXT 所有权验证**。
   报「域名未备案」是工信部数据下发到阿里云有延迟，等 1–2 小时重试。
7. 给 `help.fanyiframe.com` 申请一张 DV 证书，回第 6 屏挂上并开启 HTTPS。
   免费证书的真实入口**不在 OSS 那一屏**（「申请签发证书」跳的是付费页且预选 OV，个人申不了），
   要走 `数字证书管理服务 → 证书管理 → SSL 证书管理 V2.0 → 个人测试证书`。
   **下单只是领额度，还要在 V2.0 页签点「证书申请」填域名，提交后域名不能换。**
   额度 ¥0 / 每实名主体每年 20 张 / 有效期 90 天 / 不支持续费 / 不支持换域名 / 条款写死「不支持商业用途」。
   选「自动 DNS 验证」时系统会自己加一条 `_dnsauth.help` TXT，**签发前别删**。
   挂上后**别再点「上传并覆盖」**——重传会把已同步的实例打乱，收敛进度清零。
8. 按上面的清单上传 4 个对象，逐个核对大小。
9. **最后**才去云解析 DNS：把 `help` 那条 CNAME 的记录值改成 OSS 给的绑定目标
   （只填域名，不带 `https://`、末尾不带 `/`），TTL 用默认 10 分钟。

先做完 1–8 再改解析，这样解析一切过去页面已经是就绪状态。

**改解析之前先验证书收敛，别验一次就切。** 挂上证书后 OSS 后端实例是逐台同步的，
实测失败率走 `35% → 5% → 5% → 1.7% → 0`，约一小时归零。探针：

```
node .debug-tmp/oss-cert-verify.mjs <OSS 绑定目标的 IP> 120
```

放行判据 = **连续一批 ≥40 轮 `stale_wildcard=0`**。单批全绿不够：上一批 1.7% 时，
40 轮全对的概率本身就有五成。残留旧证书的后果是用户随机撞浏览器红锁警告页。

## 验收信号

关掉 Wi-Fi、用手机**蜂窝网络**逐条试，四条全中才算完：

| 检查 | 期望 |
|---|---|
| `/privacy` | 200，且**页面渲染出来**而不是弹下载 |
| `/` | 出下载页，iOS 按钮能跳 App Store |
| `/fanyi-1.0.0.apk` | 直接开始下载，大小 52,819,541 |
| 装一次这个 apk | 能装上、能打开 |

另外三页页脚都要能看到 `鄂ICP备2026078701号-2` 且点得开工信部网站。

## 回滚

云解析里把 `help` 的 CNAME 改回 `fanyi-help.pages.dev`，TTL 10 分钟生效。

2026-12-29 已切到 OSS 并验收通过（蜂窝四条全中；线上 `/` 7,497、`/privacy` 21,314、
`/support` 14,454、apk 52,819,541 且 `Content-Type` 为 `application/vnd.android.package-archive`）。
Pages 项目暂留作回滚路径，确认不再需要后删。

## 上线后

- **公安联网备案**：解析切到境内就等于网站开通，**30 日内**要用备案页面给的数据码去
  「全国互联网安全管理服务平台」办理。数据码有效期到 **2027-01-28，过期无法重新获取**。
  办完要把公安备案号也加进三页页脚。
- 数据码是换备案的凭据，不要截图外传，也不要写进本文件。
- 服务器公网 IP、实例 ID、备案订单号等具体值不在本文件内，见本地 `.debug-tmp/filing-values.md`（已 gitignore）。
