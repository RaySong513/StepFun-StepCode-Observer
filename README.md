<div align="center">
  <img src="assets/stepfun-stepcode-observer-title.png" width="900" alt="StepFun StepCode Observer">
  <p><strong>右键点开 StepFun，看上下文还剩多少、工具调用了几次、这一轮花了多少。</strong></p>
  <a href="#安装"><img alt="StepCode 1.1.1" src="https://img.shields.io/badge/StepCode-1.1.1-635BFF?style=flat-square"></a>
  <a href="#安装"><img alt="Node.js 22.14+" src="https://img.shields.io/badge/Node.js-22.14%2B-37854A?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white"></a>
  <a href="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml"><img alt="三平台测试" src="https://github.com/RaySong513/StepFun-StepCode-Observer/actions/workflows/installer.yml/badge.svg?branch=main"></a>
  <br>
  <a href="#平台"><img alt="macOS v0.4.0" src="https://img.shields.io/badge/macOS-v0.4.0-07877E?style=flat-square&amp;logo=apple"></a>
  <a href="#平台"><img alt="Windows Beta" src="https://img.shields.io/badge/Windows-Beta-2563EB?style=flat-square"></a>
  <a href="#平台"><img alt="Linux Beta" src="https://img.shields.io/badge/Linux-Beta-B65E16?style=flat-square&amp;logo=linux&amp;logoColor=white"></a>
</div>

<table align="center">
<tr>
<td align="center"><a href="#安装"><img src="stepfun/idle.png" width="104" alt="待机"><br><b>安装</b></a></td>
<td align="center"><a href="#看会话"><img src="stepfun/eat.png" width="104" alt="思考"><br><b>看会话</b></a></td>
<td align="center"><a href="#查费用"><img src="stepfun/wait.png" width="104" alt="等待"><br><b>查费用</b></a></td>
<td align="center"><a href="#更新与卸载"><img src="stepfun/grin.png" width="104" alt="完成"><br><b>更新与卸载</b></a></td>
<td align="center"><a href="docs/usage.md"><img src="stepfun/xd.png" width="104" alt="点击"><br><b>使用手册</b></a></td>
</tr>
</table>

## 安装

> [!IMPORTANT]
> 非官方本地补丁，仅支持脚本哈希匹配的 **StepCode 1.1.1**。安装会修改 `app.asar`，macOS 还会修改 `Info.plist` 并重新签名。请保留原版安装程序。

安装 **Node.js 22.14+**，保存工作并完全退出 StepCode。以下命令直接使用 [v0.4.0 正式包](https://github.com/RaySong513/StepFun-StepCode-Observer/releases/tag/v0.4.0)，无需 Git 或 Python。

```bash
npx --yes --package=https://github.com/RaySong513/StepFun-StepCode-Observer/releases/download/v0.4.0/stepfun-observer-0.4.0.tgz stepfun-observer install
```

只想检查兼容性？把末尾的 `install` 换成 `doctor`。找不到应用时，追加 `--app "应用目录"`。

### 平台

| 平台 | 适用范围 |
| --- | --- |
| macOS | 已验证原版 ASAR 和独立签名测试应用。签名异常时停止安装。 |
| Windows **Beta** | 需要兼容的 StepCode.exe，且未启用内嵌 ASAR 校验。 |
| Linux **Beta** | 需要 `pgrep` 和可写的解包目录，不支持只读挂载。 |

Windows 和 Linux 已通过模拟测试，尚未验证真实客户端。

## 看会话

**右键**查看上下文、Token 和缓存命中率。打开「上下文深度观察窗口」可切换会话，查看工具调用、失败次数和文件路径。无需密钥。

**拖动**角色可贴边。**左键**切换余额和台词。大小、透明度和音效可在「挂件设置」中调整。

## 查费用

在「挂件设置」填写可信的 HTTPS 余额接口和密钥。轮末费用按账户用量差额估算，共享账户或延迟入账会影响结果。

> [!NOTE]
> 密钥以明文保存在本机，卸载时保留。余额请求不会发送对话和文件路径。[查看配置与隐私说明](docs/usage.md#配置余额与隐私)

## 更新与卸载

完全退出 StepCode，按需选择一条命令。更新到 v0.4.0 会保留设置，卸载会恢复原版。

```bash
npx --yes --package=https://github.com/RaySong513/StepFun-StepCode-Observer/releases/download/v0.4.0/stepfun-observer-0.4.0.tgz stepfun-observer update
```

```bash
npx --yes --package=https://github.com/RaySong513/StepFun-StepCode-Observer/releases/download/v0.4.0/stepfun-observer-0.4.0.tgz stepfun-observer uninstall
```

写入或验证失败时会尝试自动回滚。请保留备份。[恢复与排查](docs/usage.md#恢复与排查) · [反馈问题](https://github.com/RaySong513/StepFun-StepCode-Observer/issues)

挂件与音效改编自 [antigravity-observer](https://github.com/yunjuanyunshu114-byte/antigravity-observer) · [MIT 声明](vendor/LICENSE)
