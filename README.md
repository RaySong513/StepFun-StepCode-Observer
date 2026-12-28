<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/banner.webp" width="900" alt="StepFun StepCode Observer">
  <p><strong>右键点开 StepFun，看上下文还剩多少、工具调用了几次、这一轮花了多少。</strong></p>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/releases"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/RaySong513/StepFun-StepCode-Observer?style=flat-square&amp;label=Release&amp;color=2563EB"></a>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/commits/main"><img alt="Last Commit" src="https://img.shields.io/github/last-commit/RaySong513/StepFun-StepCode-Observer?style=flat-square&amp;label=Last%20Commit&amp;color=0EA5E9"></a>
  <a href="https://www.npmjs.com/package/stepfun-observer"><img alt="npm Downloads" src="https://img.shields.io/npm/dt/stepfun-observer?style=flat-square&amp;logo=npm&amp;logoColor=white&amp;label=npm%20Downloads&amp;color=CB3837"></a>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/releases"><img alt="GitHub Downloads" src="https://img.shields.io/github/downloads/RaySong513/StepFun-StepCode-Observer/total?style=flat-square&amp;logo=github&amp;logoColor=white&amp;label=GitHub%20Downloads&amp;color=181717"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/RaySong513/StepFun-StepCode-Observer?style=flat-square&amp;label=License&amp;color=16A34A"></a>
  <br>
  <a href="#安装"><img alt="StepCode 1.1.2" src="https://img.shields.io/badge/StepCode-1.1.2-635BFF?style=flat-square"></a>
  <a href="#安装"><img alt="Node.js 22.14+" src="https://img.shields.io/badge/Node.js-22.14%2B-37854A?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white"></a>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml"><img alt="三平台测试" src="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml/badge.svg?branch=main"></a>
  <br>
  <a href="#平台支持"><img alt="macOS v0.4.6" src="https://img.shields.io/badge/macOS-v0.4.6-07877E?style=flat-square&amp;logo=apple"></a>
  <a href="#平台支持"><img alt="Windows Beta" src="https://img.shields.io/badge/Windows-Beta-2563EB?style=flat-square"></a>
  <a href="#平台支持"><img alt="Linux Beta" src="https://img.shields.io/badge/Linux-Beta-B65E16?style=flat-square&amp;logo=linux&amp;logoColor=white"></a>
</div>

<table align="center">
<tr>
<td align="center"><a href="#安装"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/idle.webp" width="104" height="104" alt="StepFun 待机"><br><b>安装</b></a></td>
<td align="center"><a href="#看会话"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/eat.webp" width="104" height="104" alt="StepFun 思考"><br><b>看会话</b></a></td>
<td align="center"><a href="#查费用"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/wait.webp" width="104" height="104" alt="StepFun 等待"><br><b>查费用</b></a></td>
<td align="center"><a href="#更新与卸载"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/grin.webp" width="104" height="104" alt="StepFun 庆祝"><br><b>更新与卸载</b></a></td>
<td align="center"><a href="docs/usage.md"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/xd.webp" width="104" height="104" alt="StepFun 眨眼"><br><b>使用手册</b></a></td>
</tr>
</table>

## 安装

适用于 **StepCode 1.1.2+**（已实测 1.1.1 / 1.1.2），需 **Node.js 22.14+**（无需 Git 或 Python）。退出 StepCode 后运行一键安装：

```bash
npx --yes stepfun-observer@latest install
```

```bash
# 仅检查环境：
npx --yes stepfun-observer@latest doctor

# 自定义安装目录：
npx --yes stepfun-observer@latest install --app "应用目录"

# 固定版本或离线包：
npx --yes stepfun-observer@0.4.6 install
```
或从 [GitHub Release](https://github.com/RaySong513/StepFun-StepCode-Observer/releases/tag/v0.4.6) 下载安装包。

> [!NOTE]
> 非官方本地补丁，安装时会自动备份原版文件，仅修改本地 `app.asar`。

### 平台支持

| 平台 | 说明 |
| --- | --- |
| **macOS** | 已实测支持 |
| **Windows (Beta)** | 可运行，欢迎反馈实测结果 |
| **Linux (Beta)** | 可运行，暂不支持 AppImage / Snap，欢迎反馈实测结果 |

## 看会话

无需配置密钥，安装后立即可用：

- **右键角色**：查看当前会话、上下文占用、累计 Token 与缓存命中率
- **深度观察窗口**：切换任意会话，查看 Token 分桶、工具调用、失败次数与读写文件
- **左键 / 拖动**：左键切换余额与台词，拖动自动贴边；大小、透明度与音效可在「挂件设置」调整

## 冰蓝泡泡

内置 8 个原创交互与会话提示音效（按下、松开、贴边、三连点，以及思考、等待、完成、失败）。右键角色打开「挂件设置」即可逐项试听，或单独关闭会话提示。

## 查费用

在「挂件设置」填入 HTTPS 余额接口与密钥，即可查看余额并在每轮结束后估算消耗。配置仅保存在本机，不会上传对话内容或文件路径，详见[余额配置说明](docs/usage.md#配置余额)。

## 更新与卸载

退出 StepCode 后按需运行：

```bash
# 更新到最新版（保留本机设置）
npx --yes stepfun-observer@latest update

# 卸载并恢复原版
npx --yes stepfun-observer@latest uninstall
```

异常时自动回滚。[恢复与排查](docs/usage.md#恢复与排查) · [反馈问题](https://github.com/RaySong513/StepFun-StepCode-Observer/issues)

> 升级 StepCode 本体前（macOS），先运行 `uninstall` 恢复原版签名，完成官方更新后再运行 `update` 重新装回挂件。

---

冰蓝泡泡为原创音效；挂件框架改编自 [antigravity-observer](https://github.com/yunjuanyunshu114-byte/antigravity-observer) · [MIT 协议](vendor/LICENSE)

![](https://github-visitor-counter-tau.vercel.app/api?repo=StepFun-StepCode-Observer&displayMode=topCountries&theme=transparent&columns=6&maxflags=60&showlabels=true)
