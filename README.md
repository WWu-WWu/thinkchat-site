# ThinkChat

ThinkChat 官网，包含产品介绍、交互示例和桌面版下载入口。

## 本地预览

在本目录运行 `python -m http.server 4173 --bind 127.0.0.1`，打开[本地预览](http://127.0.0.1:4173/)。网站使用原生 HTML、CSS、JavaScript，无需构建或环境变量。

## 发布

Vercel 从 GitHub 的 `main` 分支自动部署。主域名为 [thinkchat.site](https://thinkchat.site/)，`www` 跳转到主域名。可用 [Vercel 地址](https://thinkchat-site.vercel.app/) 单独检查部署。

安装包在独立的 [GitHub Releases](https://github.com/WWu-WWu/thinkchat-site/releases) 中发布。初始状态只展示版本信息。公开发行时，把已发布的安装包标签和文件名填入 `site.js` 的 `releaseFiles`。每个架构的值为 `{ tag: '标签', name: '资产文件名' }`，未发布的架构保留 `null`。同步核对系统要求、版本、文件大小及 SHA-256。在无登录的浏览器里验证下载链路后再对外宣布。

## 内容

示例人物与聊天记录均为虚构。

此仓库仅包含官网内容。请勿提交应用源码、测试安装包、用户聊天记录或密钥。
