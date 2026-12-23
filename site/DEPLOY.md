# site/ 两页的托管方案

`privacy.html`（隐私政策）和 `support.html`（技术支持）**托管在境外静态平台**，不占用境内备案排队。
App 的后端服务仍在阿里云 ECS 上，用主域 `fanyiframe.com`，随 App 备案单一并申报，与本文件无关。

> 服务器公网 IP、实例 ID、备案订单号等具体值不在本文件内，见本地 `.debug-tmp/filing-values.md`（已 gitignore）。

## 为什么放境外

湖北管局规定一个备案订单只能申报一项互联网信息服务，且一个云账号同时只能有一张在审订单，
所以 App 单与网站单**只能串行**：

| | 预计出号 |
|---|---|
| App 备案单（2026-12-23 已提交初审） | 2026 年 1 月底（管局最长 20 个工作日） |
| 网站备案单（App 号下来后才能提交） | 2027 年 3 月初（中间夹春节审核暂停） |

App Store 审核要求隐私政策 URL 可访问，等不到 3 月。境外节点不属于境内接入，按现行规则无需备案。

## 目标 URL

```
https://help.fanyiframe.com/privacy
https://help.fanyiframe.com/support
```

Pages 默认启用干净 URL，实测 `/privacy.html` 会 308 跳到 `/privacy`。**对外一律用不带 `.html` 的形式**，
少一次跳转，也避免日后关掉该选项导致链接失效。

URL 一旦填进 App Store Connect 就不要再改，**换托管只改解析指向，路径保持不变**。

两页之间用的是相对链接（`./support.html`），页内全是锚点，**没有任何硬编码域名**，
所以搬家不需要改一个字的页面内容。

## 部署步骤

1. Cloudflare 控制台 → Create app → **底部「继续前往 Pages」**。
   新版主列表是 Workers 流程，Workers 的自定义域名通常要求把域名 NS 迁进 Cloudflare，不要走那条。
2. 选 **拖放文件**（Direct Upload），**不要选「导入现有 Git 存储库」**：
   接 Git 的话每次更新都要从开发机推 GitHub，本机推 GitHub 需走 pin 代理，会反复卡住。
3. Pages 只接受**单个文件夹或单个 zip**。用显式清单打包，别整目录拖：

   ```powershell
   Compress-Archive -Path site\privacy.html,site\support.html,site\_headers `
     -DestinationPath .debug-tmp\fanyi-help.zip -Force
   ```

   **本文件不可上传。** 打包后必须列包内核验，确认只有这三项、且都在根层级：

   ```powershell
   Add-Type -AssemblyName System.IO.Compression.FileSystem
   [IO.Compression.ZipFile]::OpenRead('.debug-tmp\fanyi-help.zip').Entries |
     Format-Table Name, Length -AutoSize
   ```

4. 项目名决定临时地址，例如 `fanyi-help` → `fanyi-help.pages.dev`。
5. **先用 `*.pages.dev` 地址打开一次**，确认页面正常，再绑自定义域名——这样出问题能分清是页面还是解析。
6. 项目 → 自定义域 → 输入 `help.fanyiframe.com`（**只填子域**，主域留给 App 后端，且裸域加不了 CNAME）。
7. 在两条路里选 **「我的 DNS 提供商」→「开始 CNAME 设置」**，**不要选「Cloudflare DNS / 开始 DNS 转移」**——
   后者会把整个域名的解析权从万网迁走，使已有记录失效，并搅动正在审核中的备案接入信息。
8. 它会给出要手动添加的记录（实测为 名称 `help`、目标 `<项目名>.pages.dev`）。
   去阿里云云解析 DNS 加这条 CNAME，TTL 用默认 10 分钟。
9. 回 Cloudflare 点「检查 DNS 记录」。状态变「活动」+「SSL 已启用」即完成。

## 验收信号

四条同时成立才算闭环，缺一条就是没成：

| 检查 | 期望 |
|---|---|
| `curl -s -o /dev/null -w %{http_code} https://<域名>/privacy` | `200`（**不带 `-k`**，顺带证明证书有效） |
| 同一命令的 `size_download` | **等于源文件字节数**（证明传的就是这份，不是旧版或占位页） |
| `DEPLOY.md` 请求结果 | `404`（证明运维文档没被误传） |
| 响应头含 `x-robots-tag: noindex, nofollow` | 证明 `_headers` 生效 |

另外必须**用手机蜂窝网络**实测一次：宽带出口和运营商链路对境外节点的可达性不同，
`*.pages.dev` 境内可达只有第三方实测记录，不是官方保证。

## 上线后要做的事

- App 内目前**没有任何地方引用隐私政策 URL**（已 grep 确认），需要新增入口并在 12 份语言包里加键。
- App Store Connect 的「隐私政策 URL」填上面的地址。
- `privacy.html:310` 的备案占位先留着，境外期间不展示备案号。

## 以后搬回境内

前提：**该域名的网站备案号已下发**。否则域名解析到阿里云中国内地节点会被监测系统阻断。

1. 提交网站备案单（App 号下来之后才能建）；
2. ECS 上 nginx 放这两页（安全组需自行加 80/443，默认只有 22/3389/ICMP）；
3. 云解析里把 `help` 这条 CNAME 改成指向 ECS 公网 IP 的 A 记录；
4. `privacy.html:310` 填上备案号并链接到 `https://beian.miit.gov.cn`。

境外托管项目可以直接删，没有依赖。
