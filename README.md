<div align="center">
  <img src="assets/stepfun-stepcode-observer-title.png" alt="StepFun StepCode Observer" width="900">
  <p>在 StepCode 对话旁查看上下文、工具调用和每轮费用估算。</p>
  <p><strong>v0.4.0-beta.1</strong> · Node.js · StepCode 1.1.1</p>
  <p><a href="#安装">安装</a> · <a href="#使用挂件">使用挂件</a> · <a href="#费用怎么算">费用怎么算</a> · <a href="#升级与卸载">升级与卸载</a></p>
</div>

右键点击 StepFun，查看当前对话还剩多少上下文、哪些工具调用最频繁、读写过哪些文件。配置 StepThesis 接口地址和密钥后，还能查询余额，并在每轮对话结束时看到费用估算。

| 待机 | 思考 | 等待确认 | 完成 | 点击 |
| :---: | :---: | :---: | :---: | :---: |
| <img src="stepfun/idle.png" width="104" alt="待机"> | <img src="stepfun/eat.png" width="104" alt="思考"> | <img src="stepfun/wait.png" width="104" alt="等待确认"> | <img src="stepfun/grin.png" width="104" alt="完成"> | <img src="stepfun/xd.png" width="104" alt="点击"> |

> [!IMPORTANT]
> 这是非官方本地补丁，会修改 StepCode 的 `app.asar`。macOS 还会修改 `Info.plist` 并使用原有权限在本机重新签名。请保留原版安装程序。仅接受 StepCode 1.1.1 且主进程与预加载脚本哈希均匹配的构建。

## 安装

需要 Node.js 22.14+（含 npm 和 npx）。以下 GitHub 预览版命令还需要 Git，首次使用会下载源码和 TypeScript 构建依赖。尚未发布到 npm 注册表。请先保存工作，完全退出 StepCode。

```bash
npx --yes "github:RaySong513/StepFun-StepCode-Observer#feat/node-installer-v0.4" install
```

将末尾的 `install` 换成 `doctor` 可先做只读检查。若自动定位失败，追加 `--app "应用目录"`。请指定 macOS 的 StepCode.app 或 Windows、Linux 包含 resources 的安装目录。安装器需要对应用目录及其父目录有写权限，不会自动提升权限。

| 平台 | 支持范围 |
| --- | --- |
| macOS | 已用原版 ASAR 和独立签名测试应用验证。安装前后检查深层签名，签名异常会停止。 |
| Windows（实验） | 识别常见安装目录和 StepCode.exe。只接受明确未启用内嵌 ASAR 校验的兼容构建，不修改 EXE。 |
| Linux（实验） | 支持可写的解包目录，进程检查需要 pgrep。暂不支持只读 AppImage、Snap 等挂载目录。 |

Windows 和 Linux 已有模拟测试，尚未验证真实客户端。版本号相同的不同构建也可能被拒绝。

## 使用挂件

| 操作 | 功能 |
| --- | --- |
| 左键点击角色 | 依次显示余额、随机台词和关闭气泡 |
| 拖动角色 | 调整位置，靠近窗口边缘时自动贴边 |
| 右键点击角色 | 查看当前会话、模型、上下文占用、轮次、累计 Token、缓存命中率和余额 |
| 打开「上下文深度观察窗口」 | 独立切换会话，查看 Token 分桶、工具调用、失败次数和文件路径 |
| 打开「挂件设置」 | 导入密钥，调整大小、透明度、气泡、台词和音效 |

**无需密钥即可观察会话。** 挂件每 1.5 秒从 StepCode 本地服务读取活动会话的增量记录。上下文占用反映当前窗口，普通输入、缓存读取、缓存写入及输出则按会话累计。缓存命中率为缓存读取量除以全部输入量。服务端未返回上下文容量时，挂件显示最近一次输入量。

文件统计依据当前对话分支的 `read_file`、`write_file`、`edit_file` 调用及 `apply_patch` 目标，包含失败尝试，不解析终端命令内部的文件操作。

## 配置余额与隐私

1. 右键点击角色，打开「挂件设置」。填写你信任的 HTTPS 余额查询地址，例如 `https://api.example.com/usage`。示例地址仅用于说明格式，请向服务提供方确认实际地址。
2. 粘贴单行密钥，不带 `Bearer` 前缀。修改地址会清空已输入的密钥，必须重新输入才能保存。
3. 点击「保存」或按回车。输入框立即清空，重新打开时只显示地址。地址和密钥同时覆盖，保存后查询余额。验证失败不会自动恢复之前的配置。

**请求格式**。挂件向指定地址发出 HTTPS GET 请求，在 `Authorization` 头中发送 Bearer 密钥。不接受带账号密码、查询参数或片段的地址，不跟随重定向。自动查询缓存 60 秒，手动刷新跳过缓存。对话内容和文件路径不会发送到余额接口。

接口需返回 JSON，以下为虚构的有限额度响应。无限额度可设置 `unlimited` 为 `true` 并省略 `total`。轮末估算还会使用请求数和 Token 计数。

```json
{
  "data": {
    "usage_summary": {
      "used": 12.5, "total": 100, "unlimited": false,
      "cost_currency": "CNY", "period_key": "example",
      "success_calls": 8, "total_tokens": 12000, "output_tokens": 2000
    }
  }
}
```

**本机配置**。配置以明文保存在 `~/.config/stepseis-observer/config.json`，macOS 和 Linux 权限为 `0600`，Windows 依赖用户目录的访问权限。文件不存在时，挂件仅使用同时设置的 `STEPSEIS_API_URL` 和 `STEPSEIS_API_KEY`。旧版单独的 `api_key` 文件不会自动匹配新地址。从旧版升级时，请在设置里重新录入地址和密钥，确认正常后可移除旧密钥文件。不要提交配置文件、接口地址或真实密钥。

## 费用怎么算

StepThesis 返回账户累计用量。挂件取开轮前 90 秒内最近的快照，在本轮结束后重新查询，计算已用金额的差额。气泡同时保留本轮 Token 和缓存量。面板打开时，气泡会等到面板关闭后显示。

| 气泡提示 | 含义 |
| --- | --- |
| 本轮消耗（估算） | 成功请求增量与本轮模型步骤数相符，且总 Token 或输出 Token 增量匹配 |
| 同期账户增量 | 账户用量发生变化，但无法确认全部来自本轮 |
| 待结算 | 可能存在入账延迟，挂件最多自动重查三次 |
| 无起始余额 / 计费信息已变更 | 缺少可比较的快照，或密钥、计费周期、币种等发生变化 |

共享账户或并发请求可能影响估算。实际扣费以服务方账单为准。

## 升级与卸载

完全退出 StepCode。使用目标版本的安装器运行 `update`，它会从原版备份重建补丁，保留用户设置。支持迁移签名完整且备份匹配的 macOS v0.3.2。

```bash
npx --yes "github:RaySong513/StepFun-StepCode-Observer#feat/node-installer-v0.4" update
npx --yes "github:RaySong513/StepFun-StepCode-Observer#feat/node-installer-v0.4" uninstall
```

两条命令按需选择。卸载会恢复原版并保留用户配置。原版备份位于 app.asar 同级的 `.stepcode-antigravity-observer-backup`。安装、更新、卸载遇到写入或验证错误会尝试恢复操作前快照。断电、强制终止或回滚失败时请保留应用同级的隐藏事务目录（名称以 `.observer-transaction` 结尾）和原版备份，停止重试。StepCode 自身更新可能覆盖插件，检测到应用与记录不一致时安装器会停止。

## 开发与测试

```bash
npm ci
npm test
npm pack
npx --offline --yes --package=./stepfun-observer-0.4.0-beta.1.tgz stepfun-observer --help
```

本地包命令无需 Git，将 `--help` 换成操作名即可。运行时仅使用 Node.js 内置模块和系统工具。测试在临时目录模拟三种布局，存在本机原版备份时额外验证真实 ASAR。提交问题前请隐去密钥、会话内容、文件路径和账户信息。

## 致谢

挂件代码及音效改编自 [antigravity-observer](https://github.com/yunjuanyunshu114-byte/antigravity-observer)，保留了[上游 MIT 许可证及版权声明](vendor/LICENSE)。
