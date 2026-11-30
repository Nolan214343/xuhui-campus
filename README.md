# 徐汇中学同学聊天

面向徐汇中学同学的非官方邀请制文字聊天室。输入昵称后创建房间，把邀请链接分享给同学。对方打开链接填写昵称即可加入。昵称由参与者自行设置。每个人须保持网页在线，消息只显示在本次页面会话中。

## 发布和本地预览

GitHub Pages 发布源为 `main` 分支根目录，入口为 `index.html`。网页使用 [Trystero](https://trystero.dev/) 建立浏览器之间的 WebRTC 数据通道；其公共 Nostr 中继交换加密的连接信令。消息在连接后的浏览器之间传输。公共中继连通性与本地网络条件会影响建立连接。

在项目根目录启动本地预览服务。

```powershell
pwsh.exe -NoLogo -NoProfile -Command "python -m http.server 8761 --bind 127.0.0.1"
```

打开 [本地预览](http://127.0.0.1:8761/)，用两组浏览器会话和同一个邀请链接验证双向消息。生产页面必须通过 HTTPS 加载。

## 第三方素材与代码

- `assets/chongsi.webp` 由[韩笃一的崇思楼照片](https://commons.wikimedia.org/wiki/File:Chongsi_Building_Xuhui_High.JPG)缩放并转码，沿用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 授权。
- `assets/vendor/` 内包含 `trystero@0.27.0` 的浏览器 ESM 包及其依赖许可。包由 esbuild 编译，页面直接从本仓库加载。
