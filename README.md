# 盒子助手 · 飞牛 fnOS 版 [![bilibili](https://img.shields.io/badge/_B站_·_反馈-A0AABC?style=flat&logo=bilibili&logoColor=fff&labelColor=FB7299&color=3a3a44)](https://www.bilibili.com/video/BV1e4sp6nETW/)

- 飞牛 Native 应用：**点飞牛桌面图标 → 打开的就是盒子助手网页**（经统一网关，
与 NAS 登录态同源）
- 📦 装应用：把手机/电脑上的 .apk / .xapk / .apkm 直接装进盒子（支持批量、自动按盒子架构把关，装错版本会当场提醒你）。
- 🗂 管应用：看已装列表，启动 / 强制停止 / 卸载 / 清除数据，系统应用可禁用。
- 🎮 当遥控器：方向键、返回、主页、菜单、音量、电源、播放/快进退、流媒体info键。
- ⌨️ ADB 终端 + 截图 + 重启，还有完整设备信息（型号、CPU、内存、存储占用等）。
- 📡 无线调试配对：支持无线调试模式下的配对与连接，适用于少部分（约 1%）必须用无线调试的盒子或电视。
- 🔍 局域网扫描：自动发现同网段的盒子与电视，识别品牌图标；NAS 双网口 / 多网段时，上级路由那侧的设备也能一并扫到。
- 🗃️ 设备列表：记住多台设备，置顶 / 重命名 / 一键切换，存 NAS 持久保存，连接状态实时标记。
- ✍️ 中英文文字输入：内置极小输入法 ADBKeyBoard（约 18KB、无广告、不联网），把中文 / 长文本直接打进电视当前聚焦的输入框。
- 🔑 多端一次授权：盒子密钥安全存进 NAS 共享，电脑 / 手机 / 平板配对一次即可通用，换设备免重复授权。
- 🕒 一键改 NTP：修正盒子时间 / 时区，避免安装、登录因时间错乱失败。
- ⭐ 推荐安装：内置常用电视应用入口，手头没有安装包也能直接挑现成的（含 XAPK / APKM 合集）。

## 截图
<!-- ✅ 点图片看原图 -->
[<img src="screenshot/boxadb_hero.jpg" width="1080" alt="盒子助手界面">](https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/boxadb_hero.jpg)

### 新功能一览
<!-- 点缩略图看原图；这些是按真实界面排版的功能示意图 -->
<table>
  <tr>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/overview-fnos.png"><img src="screenshot/overview-fnos.png" width="470" alt="功能总览"></a><br><b>功能总览</b></td>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/scan-fnos.png"><img src="screenshot/scan-fnos.png" width="470" alt="局域网扫描"></a><br><b>局域网扫描（含跨网段）</b></td>
  </tr>
  <tr>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/devlist-fnos.png"><img src="screenshot/devlist-fnos.png" width="470" alt="设备列表"></a><br><b>设备列表 · 多设备管理</b></td>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/textinput-fnos.png"><img src="screenshot/textinput-fnos.png" width="470" alt="中英文文字输入"></a><br><b>中英文文字输入</b></td>
  </tr>
  <tr>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/auth-fnos.png"><img src="screenshot/auth-fnos.png" width="470" alt="多端一次授权"></a><br><b>多端一次授权</b></td>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/appmgmt-fnos.png"><img src="screenshot/appmgmt-fnos.png" width="470" alt="应用管理"></a><br><b>应用管理 · 卸载禁用</b></td>
  </tr>
  <tr>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/deviceinfo-fnos.png"><img src="screenshot/deviceinfo-fnos.png" width="470" alt="设备信息"></a><br><b>设备信息</b></td>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/install-fnos.png"><img src="screenshot/install-fnos.png" width="470" alt="安装应用"></a><br><b>安装应用</b></td>
  </tr>
  <tr>
    <td align="center"><a href="https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/terminal-fnos.png"><img src="screenshot/terminal-fnos.png" width="470" alt="网页终端"></a><br><b>网页终端</b></td>
    <td></td>
  </tr>
</table>


## 在 fnOS 安装

应用中心 → [手动安装fpk](https://github.com/wukongdaily/boxadb-fnos/releases) 或 在飞牛应用商店内搜索盒子助手下载安装即可（商店的版本可能低于release中发布的版本）


## 相关项目

本项目以桌面 / 网页版「盒子助手」为起点做飞牛 fnOS 原生移植，现已**独立维护一棵源码树**，并在移植基础上新增了飞牛专属能力（局域网扫描、设备列表、中英文文字输入、多端一次授权等）。下面几个版本按场景二选一：

- **[boxadb（桌面 / 网页版）](https://github.com/wukongdaily/boxadb)** —— 任何电脑开本地桥，浏览器直接访问 <https://wukongdaily.github.io/boxadb/>，还支持 WebUSB 数据线直连
- **[boxadb-istoreos（iStoreOS版）](https://github.com/wukongdaily/boxadb-istoreos)** —— 盒子助手跑在 iStoreOS 路由器上
- **[boxadb-ugos（绿联版）](https://github.com/wukongdaily/boxadb-ugos)** —— 盒子助手跑在绿联 NAS 上、经统一网关与登录态同源，手机在客厅也能开网页连盒子
- **[boxadb（Docker版）](https://hub.docker.com/r/wukongdaily/boxadb)** —— 盒子助手跑在任何NAS或软路由上、手机在客厅也能开网页连盒子。
- **boxadb-fnos（本项目 · 飞牛版）** —— 盒子助手跑在NAS、经统一网关同源，手机在客厅也能开网页连盒子，不必在每台电脑另开桥。

## 注意事项
本项目要使用**https**访问飞牛页面，如果你是用手机app访问飞牛，记得勾选https选项。

[<img src="screenshot/screenshot_https.jpeg" width="200" alt="盒子助手界面">](https://raw.githubusercontent.com/wukongdaily/boxadb-fnos/main/screenshot/screenshot_https.jpeg)

## 第三方组件致谢

- **[@yume-chan/ya-webadb (Tango)](https://github.com/yume-chan/ya-webadb)** —— ADB 协议引擎（Simon Chan，MIT）
- **[xterm.js](https://xtermjs.org/)** —— 浏览器终端（MIT）
- **[fflate](https://github.com/101arrowz/fflate)** —— APK/XAPK 解包（MIT）
- **[ADBKeyBoard](https://github.com/senzhk/ADBKeyBoard)** —— 中英文文字输入所用的极小输入法（© senzhk，**GPL-2.0**，已内置于 `boxadb/app/www/assets/ADBKeyboard.apk`）
- **设备品牌 Logo** —— 各厂商商标归其权利人所有，仅用于设备识别展示

前端 JS 依赖的版权声明与许可全文见 [`boxadb/app/www/js/vendor/THIRD-PARTY-LICENSES.md`](boxadb/app/www/js/vendor/THIRD-PARTY-LICENSES.md)；ADBKeyBoard 与品牌 Logo 的致谢见 [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)。

## 许可

[MIT](LICENSE)


## ❤️ 想支持作者 ☕️
<a href="https://wkdaily.cpolar.cn/01" target="_blank">
  <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png"
       alt="Buy Me A Coffee"
       style="width:15%; height:auto;">
</a>
