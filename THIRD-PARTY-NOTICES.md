# 第三方组件与开源协议

本仓库自身代码采用 **MIT License**（见根目录 `LICENSE`）。除自研代码外，安装包内还内置了以下第三方组件，各自遵循其原始许可证：

## 前端引擎（MIT）
位于 `boxadb/app/www/js/vendor/`，均为预构建产物：

| 组件 | 来源 | 版本 | 许可 |
|---|---|---|---|
| adb.js / stream-extra.js / struct.js / no-data-view.js / event.js / async.js / adb-credential-web.js | [@yume-chan/ya-webadb (Tango)](https://github.com/yume-chan/ya-webadb) | v2.6.4 | MIT |
| adb-daemon-webusb.js | 同上（WebUSB 直连传输） | v2.3.2 | MIT |
| xterm.js / addon-fit.js | [xterm.js](https://xtermjs.org/) | — | MIT |
| fflate.js | [fflate](https://github.com/101arrowz/fflate) | v0.8.2 | MIT |

各许可全文与版权声明见 `boxadb/app/www/js/vendor/THIRD-PARTY-LICENSES.md` 与 `VENDOR-NOTICE.md`。

## 内置输入法 ADBKeyBoard（GPL-2.0）
位于 `boxadb/app/www/assets/`：

- 组件：**ADBKeyBoard**（`ADBKeyboard.apk`）
- 用途：「文字输入」标签页，把中文 / emoji 通过 adb 广播提交到电视聚焦的输入框
- 来源：https://github.com/senzhk/ADBKeyBoard （release v2.5-dev）
- 许可：**GNU GPL-2.0**，全文见 `boxadb/app/www/assets/ADBKeyboard-GPL-2.0.txt`，说明见 `ADBKeyboard-NOTICE.txt`
- 使用方式：本应用仅**原样内置、未修改**该 APK，通过 Android 系统广播（`am broadcast -a ADB_INPUT_*`）与之通信，**不与本应用代码链接**；其源码可从上述 GitHub 仓库获取。

> 注：ADBKeyBoard 为独立程序、以 GPL-2.0 分发；本应用（MIT）只是调用它，二者许可互不影响。

## 设备品牌图标（`boxadb/app/www/assets/brands/`）
设备列表用各品牌官方 logo 标识设备品牌，来源如下：

- **Simple Icons**（https://simpleicons.org/）：xiaomi、sony、google、samsung、lg、huawei、honor、lenovo、amazon、meizu、vivo、oppo、oneplus、asus —— 图标 SVG 为 **CC0（公共领域）**。
- **Wikimedia Commons**：hisense、tcl、skyworth、changhong、haier、letv、philips、xgimi、coocaa、himedia、onn —— 各文件的许可见其在 Commons 的页面（多为商标性图像）。
- **用户提供 / 官方渠道**：sharp、pptv、konka、dangbei、tmall、toshiba、jiguang(腾讯极光)、phicomm、zidoo、panasonic、nvidia。

**商标声明**：上述所有品牌名称与标志（logo）均为**各自商标/著作权权利人所有**。本项目仅以**指示性合理使用**方式展示，用于**标识用户设备的品牌**，不代表任何官方授权、赞助或隶属关系；本应用不修改其样式，也不将其用作本项目自身的标识。如相关权利人要求移除对应图标，请提 Issue，我们会及时下架。
