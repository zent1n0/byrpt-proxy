# 部署到 Cloudflare Workers

准备支持 Wrangler 4 的 Node.js、Cloudflare Workers 账号，以及该账号下可绑定 Custom Domains 的 DNS 区域。默认传输使用账号的 Workers VPC 与 Zero Trust Gateway。部署凭据需有 Worker 部署权限，配置 VPC Network Binding 时还需相应账号的 Connectivity Directory Admin 权限。

```sh
npm install
npm test
npm run build
cp config/wrangler.example.toml wrangler.toml
```

在根目录的 `wrangler.toml` 中设置 Worker 名称及两个域名。将 `DIRECT_HOST` 设为 `direct.` 加上 `PUBLIC_HOST`，并同步修改两个 `routes.pattern`。维持 `custom_domain = true`、`workers_dev = false` 和 `preview_urls = false`。模板使用 `EGRESS` 绑定和 `cf1:network`，通过账户默认网络接入 Gateway。[Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [Cloudflare VPC Networks](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/)

检查 Gateway 策略允许访问所需的上游，保持相关流量的 TLS 解密关闭，并确认日志策略适合含凭据或签名参数的流量。在自有环境确认域名与访问范围后，将 `PROXY_ENABLED` 从 `"false"` 改为 `"true"`。

```sh
npx wrangler deploy --dry-run
npx wrangler login
npm run deploy
```

验证两个域名的登录页、静态资源、登录后 Cookie 共享，以及下载、RSS、OSS 的默认策略与 `proxy=0/1` 覆盖。使用浏览器完成登录，避免把凭据、订阅 URL、原始请求日志或截图提交到仓库。

代理分支在 Gateway 绑定缺失时返回 503，上游网络请求失败通常返回 502。网络失败后保持当前传输策略，并且不重试登录 POST。维护者可显式使用 `UPSTREAM_TRANSPORT = "worker"` 检查普通 Worker 出口。正式启用前应确认所选出口能按原站授权正常访问。
