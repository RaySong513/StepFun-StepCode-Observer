<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/banner.webp" width="900" alt="StepFun StepCode Observer">
  <p><strong>右键点开 StepFun，看上下文还剩多少、工具调用了几次、这一轮花了多少。</strong></p>
  <a href="#安装"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/runtime.svg" alt="StepCode 1.1.1 · Node.js 22.14+"></a>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml"><img alt="三平台测试" src="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml/badge.svg?branch=main"></a>
  <br>
  <a href="#平台支持"><img src="https://cdn.jsdelivr.net/gh/RaySong513/StepFun-StepCode-Observer@caf42bef3b5b8e432669b118df73c552699ef362/assets/readme/platforms.svg" alt="macOS · Windows Beta · Linux Beta"></a>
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

适用于 **StepCode 1.1.1**，需 **Node.js 22.14+**（无需 Git 或 Python）。保存工作并完全退出 StepCode 后运行以下命令。

```bash
npx --yes stepfun-observer@latest install
```

- 只读检查可将末尾 `install` 换为 `doctor`。
- 自定义安装目录可追加 `--app "应用目录"`。

如需固定版本，可将 `@latest` 换成 `@0.4.2`，或从 [GitHub Release](https://github.com/RaySong513/StepFun-StepCode-Observer/releases/tag/v0.4.2) 下载安装包。

> [!NOTE]
> 本项目为非官方本地补丁，安装时会自动备份原版文件，修改本地 `app.asar`（macOS 还会更新 `Info.plist` 并重签）。

### 平台支持

| 平台 | 说明 |
| --- | --- |
| **macOS** | 已验证从 v0.3.2 升级至 v0.4.1，签名异常时停止安装 |
| **Windows (Beta)** | 需可写的 StepCode 安装目录和未启用内嵌 ASAR 校验的兼容构建 |
| **Linux (Beta)** | 需可写解包目录与 `pgrep`，欢迎反馈实测结果 |

## 看会话

无需配置密钥，安装后立即可用：

- **右键角色**：查看当前会话、上下文占用、累计 Token 与缓存命中率
- **深度观察窗口**：切换任意会话，查看 Token 分桶、工具调用、失败次数与读写文件
- **左键 / 拖动**：左键切换余额与台词，拖动自动贴边；大小、透明度与音效可在「挂件设置」调整

## 冰蓝泡泡

右键角色 → 挂件设置 → 交互音效。默认使用「冰蓝泡泡」，可逐项试听 8 个声音，也可切回原来的三套音效。关闭「会话提示」可只保留点击和拖动音效。

## 查费用

在「挂件设置」填入 HTTPS 余额接口与密钥，即可查看余额并在每轮结束后估算消耗。密钥以明文保存在本机，不会上传对话内容或文件路径，详见[余额配置说明](docs/usage.md#配置余额)。

## 更新与卸载

完全退出 StepCode 后，按需选择一条命令。

```bash
# 更新到最新版（保留本机设置）
npx --yes stepfun-observer@latest update
```

```bash
# 卸载并恢复原版
npx --yes stepfun-observer@latest uninstall
```

写入或验证失败时会尝试自动回滚。[恢复与排查](docs/usage.md#恢复与排查) · [反馈问题](https://github.com/RaySong513/StepFun-StepCode-Observer/issues)

---

冰蓝泡泡为原创音效。挂件与旧版音效改编自 [antigravity-observer](https://github.com/yunjuanyunshu114-byte/antigravity-observer) · [MIT 协议](vendor/LICENSE)
