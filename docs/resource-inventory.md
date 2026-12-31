# 2026-12-30 第一轮资源盘点（登录后）

采样方法：浏览器 DOM 中 href/src/action/poster/data-src/background 属性中可解析为 HTTP(S) 的 URL，按页面及资源类型计数。仅统计引用，不访问下载、订阅 URL；查询参数值未记录。重复引用计数；iframe 独立采样；没有完整 HAR。

| 页面 | 链接 | 图片 | Script | Link | 总引用 |
|---|---:|---:|---:|---:|---:|
| / | 171 | 213 | 18 | 27 | 433 |
| /torrents.php | 544 | 217 | 18 | 25 | 805 |
| /details.php | 45 | 165 | 18 | 26 | 257 |
| /forums.php | 133 | 8 | 16 | 25 | 182 |
| /usercp.php | 59 | 9 | 16 | 25 | 110 |
| /getrss.php | 41 | 18 | 16 | 25 | 101 |
| /shoutbox.php | 0 | 0 | 17 | 24 | 41 |
| /kbn/frame.html | 0 | 0 | 2 | 0 | 2 |
| /fun/fun.php | 0 | 72 | 4 | 6 | 82 |

共 2013 个引用（包含表单与 iframe）。

## 同源路径清单
- /css/、/css/jquery/、/css/tippy/
- /styles/、/styles/Glaze/
- /js/、/js/jquery/
- /pic/、/pic/category/chd/byrbt/chs/、/pic/smilies/、/pic/forum_pic/chs/
- /oss/userfiles/（无扩展名的图片对象；用户提供的预期行为：302 至 oss.byr.pt。v0.2.0 已实现默认直连与 proxy=1 单跳转发，真实 Location 尚未抓取验证）
- /imdb/images/
- /kbn/（Live2D: frame.html, engine.js, kbnloader.js）
- /fun/（fun.php, fun.js, fun.css, fun_theme.css）
- /favicon.ico、/opensearch.php
- /shoutbox.php（iframe + 表单）
- /api/badge.php、/api/shoutbox.php、/api/bangumi.php、/api/getdata.php（内联代码字面量，不等同于已验证网络请求）
- /comment.php、/subtitles.php（详情页表单）
- /getrss.php（POST 生成 RSS 的页面，仍需反代）
- /torrentrss.php（HTML link 标签中的相对 RSS 自动发现地址）
- /download.php（首页 10 处、列表 50 处、详情 2 处，链接只有 id 参数，默认直连）
- 所有常规页面：/index.php、/torrents.php、/details.php、/forums.php、/usercp.php 等。

## 外部站点
外部脚本：ia.media-imdb.com（种子页及详情页）。
外部超链接：bbs.byr.cn、byrio.org、transmissionbt.com、tv.byr.cn、www.byr.edu.cn、www.google.com、www.hbspy.moe、www.imdb.com、www.microsoft.com、www.mozilla.org、bgm.tv。
均默认保持原地址。

## 仍须验证
动态 AJAX、CSS 资源依赖、WebSocket/Live2D、真实 RSS XML、下载鉴权、Response headers、具体 Cloudflare 出口。
