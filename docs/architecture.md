# 架构与路由策略

Worker 只接受配置中的两个 HTTPS 主机。入口按域名和资源路径决定上游请求或直连行为。代理请求默认通过 Workers VPC 的 `EGRESS` 绑定出站，经 Zero Trust Gateway 到达 BYRPT 或 OSS。

| 资源 | 主代理域名 | `direct.` 子域名 |
| --- | --- | --- |
| 普通页面和站内静态资源 | 代理 | 代理 |
| `/download.php`、`/torrentrss.php` | 代理，链接附加 `proxy=1` | 直连原站 |
| `/oss/*` | 解析资源，最多跟随一次到固定 OSS 上游的重定向 | 将上游原始重定向返回客户端 |
| `/announce.php`、`/scrape.php` | 直连 | 直连 |

下载、RSS 和 OSS resolver 上的 `proxy=0/1` 覆盖域名默认值。强制模式下，绝对 OSS 链接重写到内部 `/__oss/*` 路由。内部路由总是代理，保留原始签名查询参数。普通页面的业务查询参数保留。

Worker 改写站内导航、HTML 资源属性、部分 CSS 和 JavaScript 中的 URL。种子和 RSS XML 以原始响应体返回。直连下载可能需要原站自身的会话，RSS XML 中保留的原站 URL 也可能需要客户端具备 IPv6 连通性。

普通上游会话 Cookie 的 Domain 改写为 `PUBLIC_HOST`，由主代理域名和子域名共享。保留 `__Host-` Cookie 的 host-only 语义以及原有 Cookie 属性。此方案使用浏览器 Cookie 作用域，无需额外会话存储。两域名及能接收该 Domain Cookie 的其他子域名应由同一可信方控制。

OSS 对象请求仅支持 GET 和 HEAD，可流式传输 Range 响应。对象请求只透传资源协商所需的头，隔离浏览器凭据。OSS 响应使用沙箱、下载约束和私有缓存策略。
