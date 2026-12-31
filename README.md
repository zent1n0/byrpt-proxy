# BYRPT Reverse Proxy

[English](README.en.md)

BYRPT 反向代理，运行于 Cloudflare Workers。适用于有权访问原站的用户，请遵守原站规则和内容许可。

同一个 Worker 使用两个嵌套域名。主域名默认代理下载、RSS 和 OSS 资源，`direct.` 子域名默认让客户端直连这些资源。普通页面在两个域名下均由 Worker 代理。

## 部署前提

- **Cloudflare Zero Trust Free（免费版）**。在部署 Worker 的同一个 Cloudflare 账户下初始化 Zero Trust。项目通过 Workers VPC 的默认网络 `cf1:network` 接入 Gateway。 [Workers VPC 文档](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/)
- 一个已在该账户下激活的 Cloudflare DNS 区域，以及两个可用于 Worker Custom Domains 的嵌套域名，例如 `byrpt.example.com` 和 `direct.byrpt.example.com`。
- 本地已安装支持 Wrangler 4 的 Node.js 和 npm，并已取得项目源码。

## 手工部署

1. **在 Cloudflare Dashboard 初始化。** 添加自有域名，按提示更新域名服务器并等待 DNS 区域激活。进入 **Zero Trust** 创建组织并选择 **Free**。在 **Traffic controls → Traffic settings → Proxy and inspection** 中开启 Gateway 的 TCP 代理，保持 TLS 解密关闭，并确认 Gateway 策略允许访问上游。
2. **在项目根目录安装依赖并复制配置。**

   ```sh
   npm install
   cp config/wrangler.example.toml wrangler.toml
   ```

   在根目录的 `wrangler.toml` 中设置 Worker 名称，替换 `PUBLIC_HOST`、`DIRECT_HOST` 及对应的两个 `routes.pattern`。`DIRECT_HOST` 必须是 `direct.` 加上 `PUBLIC_HOST`。保留模板中的 `EGRESS` 绑定和 `cf1:network`。
3. **登录、预检并部署。** Wrangler 直接打包 `src/index.js`。Cloudflare 在绑定 Custom Domains 时配置 DNS 记录并签发证书。若 VPC 绑定报权限错误，请使用具备 Worker 部署权限和 **Connectivity Directory Admin** 的凭据。 [Custom Domains 文档](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

   ```sh
   npx wrangler login
   npm test
   npx wrangler deploy --dry-run
   npm run deploy
   ```

4. **检查部署结果。** 在 Dashboard 确认 Worker 绑定了两个自定义域名和 `EGRESS`，再用浏览器打开两个域名的 `/login`，确认页面和静态资源均能加载。

## 维护文档

`npm run build` 可生成独立的 ES 模块 `dist/worker.js`，供需要单文件的场景使用。

- [部署详情与故障排查](docs/deployment.md)
- [架构与路由策略](docs/architecture.md)
- [资源清单](docs/resource-inventory.md)
- [开发与维护约定](AGENTS.md)
- [许可证](LICENSE)
