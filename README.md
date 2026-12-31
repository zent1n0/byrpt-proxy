# BYRPT Reverse Proxy

BYRPT 反向代理，运行于 Cloudflare Workers。适用于有权访问原站的用户，请遵守原站规则和内容许可。

同一个 Worker 使用两个嵌套域名。主域名默认代理下载、RSS 和 OSS 资源，`direct.` 子域名默认让客户端直连这些资源。普通页面在两个域名下均由 Worker 代理。

```sh
npm install
npm test
npm run build
```

测试使用 Node.js 内置测试运行器。构建生成可独立上传的 ES 模块 `dist/worker.js`。Wrangler 从 `src/index.js` 打包。

- [Cloudflare Workers 部署](docs/deployment.md)
- [架构与路由策略](docs/architecture.md)
- [资源清单](docs/resource-inventory.md)
- [开发与维护约定](AGENTS.md)
- [许可证](LICENSE)
