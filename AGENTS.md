# 项目维护指南

BYRPT Reverse Proxy 是面向有权访问 BYRPT 的用户的 Cloudflare Worker。公开版本 0.1.0 沿用原有的双域名和 Gateway 实现。

- `src/index.js` 处理请求、上游传输、响应与 Cookie 重写，以及 OSS 资源隔离。
- `src/policy.js` 定义固定上游、路由决策和 URL 重写规则。
- `test/policy.test.js` 用 Node.js 内置测试运行器和模拟上游验证路由与响应行为。
- `scripts/bundle.mjs` 生成独立 Worker 模块 `dist/worker.js`。
- `config/wrangler.example.toml` 是可公开的部署模板，`docs/` 保存架构、资源清单与部署文档。

两个域名共享主代理域名的 Domain Cookie。保留 `__Host-` Cookie 的 host-only 语义。Tracker 始终直连，RSS XML 和种子响应体原样透传。下载、RSS 和 OSS resolver 路径支持 `proxy=0/1`，内部 `/__oss/` 路径保留签名查询参数。OSS 对象上游只接收资源请求所需的头。详见[路由策略](docs/architecture.md)。

默认上游传输使用 `EGRESS` VPC Network Binding，经 Cloudflare Gateway 出站。保留绑定不可用时的失败关闭行为，以及登录 POST 不自动重试的约定。

部署前运行 `npm test` 和 `npm run build`，将模板复制为仓库根目录的 `wrangler.toml`。配置自己的两个 Custom Domains、Gateway 和 `EGRESS` 绑定，并按[部署文档](docs/deployment.md)执行 Wrangler 预检。只有获得部署授权后才运行 `npm run deploy`。

提交前检查暂存内容。模板与测试使用示例域名和虚构数据。实际账号标识、域名、令牌、Cookie、passkey、订阅链接、排查日志及构建产物保留在本地。
