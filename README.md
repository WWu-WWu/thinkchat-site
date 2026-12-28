# ThinkChat 官网

[首页](https://thinkchat.site/) · [实机教程](https://thinkchat.site/demo) · [网站隐私与图片署名](https://thinkchat.site/privacy)

## 本地开发

使用 Node.js 22 或 24。安装依赖后启动仅监听本机的开发服务。

```sh
npm ci
npm test
npm run dev
```

打开 http://127.0.0.1:4173/ 。本地服务只用内存保存测试数据，重启即清空。本地用户名默认为 `admin`，可使用 `TC_TEST_USER` 覆盖。测试密码由临时开发环境的 `TC_TEST_LOGIN` 指定，至少 8 个字符。开发或测试请使用独立账号。

## 发布与暂停

GitHub main 分支触发 Vercel 自动构建。Cloudflare 管理 DNS。网站使用 Node 函数，静态输出只列入样式、脚本和品牌资源。页面和演示图每次请求检查同一个暂停状态。暂停会返回 503，管理入口保留。这个开关不删除已有下载、浏览器副本、Git 历史或其他独立部署。

管理页使用区分大小写的用户名和密码。生产环境配置服务端变量 PANEL_USERNAME、PANEL_PASSWORD_HASH（由 lib/account.js 的 hashPassword 生成）和独立的 PANEL_SESSION_SECRET（至少 32 字符）。任一字段变更后重新部署即可撤销旧会话。PANEL_DATA_KEY 为另一个独立的 32 字节随机密钥的十六进制，配合私有 Vercel Blob 存储使用。更改账号请保留数据密钥，否则已有索引无法解密。

访问记录限成功写入的页面 GET 请求，不含静态资源和管理 API。服务端根据请求头推测访问类型，浏览器导航不等于真人身份认证。无法检查暂停状态时，公开页面默认暂停。

## 统计面板

管理员可查看近 1 小时、24 小时和 7 天的请求趋势。排行和详情共用筛选条件，单击时段只缩小明细范围。CSV 默认使用掩码 IP。下载中心打开次数与主动查看的教程按页面去重，只统计提供了操作凭据的页面。教程在页面第一次隐藏或离开时上报，超出 30 分钟的票据会失效。新维度缺失的旧记录显示“未采集”。

日志使用 AES-256-GCM 加密后发往 Vercel Queues。仅在管理员读取统计时按需拉取，合并写入私有 Blob 后才确认消息。使用固定区域 iad1，跨部署读取同一生产主题。单次读取最多处理 200 条排队消息，面板有积压提示时可刷新。队列发送失败时回退到独立加密存储。旧记录和归档合并时按密文去重，报告范围严格限制在最近 7 天。队列保留 7 天，归档按剩余天数向上取整设置过期时间。留意队列和存储配额，写入或读取失败会影响统计。

## 访问来源

新记录优先采用 Vercel 的 [x-vercel-ip-country](https://vercel.com/docs/headers/request-headers#x-vercel-ip-country)。管理员查看记录时，缺失国家代码的 IP 在服务器上离线查询，不改写历史记录或延长保留时间。筛选使用两位国家代码，ZZ 表示未知。国家或地区仅是网络出口的估计位置。

离线数据来自 [sapics/ip-location-db 的 server-country](https://github.com/sapics/ip-location-db#country)，遵循 [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/)。仓库中的 data/server-country.mmdb 是 2026-12-14 的快照。更新时从[上游发行页](https://github.com/sapics/ip-location-db/releases/download/latest/server-country.mmdb) 替换该文件，核对来源和日期后运行测试。

## 内容维护

实机截图使用示例故事与虚构资料。不同版本的界面可能略有差异。教程放在 guide.json，按章节与小节排序，每节配图引用 assets/ui 下的 WebP 文件。首页使用原始截图制作的无声动图。图片署名详见 privacy.html。

公开发行时，将已批准的 GitHub Release 标签和资产文件名填入 site.js 的 releaseFiles。每个架构的值为 { tag, name }，尚未发布的保留 null。同步核对版本状态、系统要求、文件大小和 SHA-256。不要提交桌面应用源代码、测试安装包、未完成的宣传材料、真实聊天记录或任何密钥。
