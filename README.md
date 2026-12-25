<div align="center">
  <img src="assets/stepfun-stepcode-observer-title.png" alt="StepFun StepCode Observer" width="900">
  <p>在 StepCode 对话旁查看上下文、工具调用和每轮费用估算。</p>
  <p><strong>v0.3.2</strong> · macOS · StepCode 1.1.1</p>
  <p><a href="#安装">安装</a> · <a href="#使用挂件">使用挂件</a> · <a href="#费用怎么算">费用怎么算</a> · <a href="#升级与卸载">升级与卸载</a></p>
</div>

右键点击 StepFun，查看当前对话还剩多少上下文、哪些工具调用最频繁、读写过哪些文件。配置 StepThesis 接口地址和密钥后，还能查询余额，并在每轮对话结束时看到费用估算。

| 待机 | 思考 | 等待确认 | 完成 | 点击 |
| :---: | :---: | :---: | :---: | :---: |
| <img src="stepfun/idle.png" width="104" alt="待机"> | <img src="stepfun/eat.png" width="104" alt="思考"> | <img src="stepfun/wait.png" width="104" alt="等待确认"> | <img src="stepfun/grin.png" width="104" alt="完成"> | <img src="stepfun/xd.png" width="104" alt="点击"> |

> [!IMPORTANT]
> 这是非官方本地补丁。安装器会修改 StepCode 的 `app.asar` 和 `Info.plist`，并对应用进行本机 ad-hoc 重签。仅支持通过文件哈希检查的 macOS 版 StepCode 1.1.1。请保留原版安装程序，应用更新可能覆盖补丁。

## 安装

需要 Python 3.9 或更高版本。建议安装 Node.js 20 或更高版本，以便安装器检查 JavaScript 语法。无需安装第三方依赖。

1. [下载 ZIP](https://github.com/RaySong513/StepFun-StepCode-Observer/archive/refs/heads/main.zip) 并解压，在解压后的目录打开终端。也可以用 Git 获取源码。

   ```bash
   git clone https://github.com/RaySong513/StepFun-StepCode-Observer.git
   cd StepFun-StepCode-Observer
   ```

2. 保存工作，按 **⌘Q** 完全退出 StepCode。检查原版应用和补丁兼容性。这两条命令不会修改应用。

   ```bash
   python3 stepcode_hud_patch.py check
   python3 stepcode_hud_patch.py dry-run
   ```

3. 确认签名与完整性检查通过、没有旧补丁或备份，并且试运行成功后，安装并复查。

   ```bash
   python3 stepcode_hud_patch.py install
   python3 stepcode_hud_patch.py check
   ```

4. 确认输出包含以下结果，再打开 StepCode。

   ```text
   HUD markers: main=True, preload=True, legacy=False
   ASAR integrity hash matches: True
   Code signature valid: True
   ```

默认应用路径为 `/Applications/StepCode.app`。如果安装在其他位置，给每条命令追加 `--app "/实际路径/StepCode.app"`。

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

**本机配置**。配置以明文保存在 `~/.config/stepseis-observer/config.json`，权限为 `0600`。文件不存在时，挂件仅使用同时设置的 `STEPSEIS_API_URL` 和 `STEPSEIS_API_KEY`。旧版单独的 `api_key` 文件不会自动匹配新地址。从旧版升级时，请在设置里重新录入地址和密钥，确认正常后可移除旧密钥文件。不要提交配置文件、接口地址或真实密钥。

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

完全退出 StepCode，然后运行以下命令。升级时先卸载旧版，确认恢复成功后再按安装步骤操作。

```bash
python3 stepcode_hud_patch.py uninstall
python3 stepcode_hud_patch.py check
```

备份位于应用包内的 `Contents/Resources/.stepcode-antigravity-observer-backup`。成功卸载会恢复应用文件并移除备份，保留本机密钥。若不再使用，可自行删除上述配置文件并取消相应环境变量。

### 常见问题

- **写入被拒绝**。确认 StepCode 已完全退出，并检查 macOS「系统设置 → 隐私与安全性 → App 管理」中运行安装命令的终端是否有权限。
- **已有备份或补丁标记**。请勿强行覆盖或手动删除备份。先确认安装的补丁版本，使用对应版本的卸载命令。
- **版本、哈希或签名检查失败**。停止安装，保留备份，并恢复受支持的原版应用后重试。

## 开发与测试

`stepcode_hud_patch.py` 负责打包、校验、安装和恢复。`payload/` 包含余额查询、会话统计、面板和主题。`stepfun/` 包含五张 540 × 540 透明 PNG，`assets/sounds/` 包含交互音效。

```bash
python3 -B -m unittest discover -s tests -v
node --test tests/*.test.cjs
```

应用包测试需要本机原版或安装备份。密钥测试使用独立临时目录和模拟响应，无需真实账户。提交问题时请隐去密钥、会话内容、文件路径和账户信息。

## 致谢

挂件代码及音效改编自 [antigravity-observer](https://github.com/yunjuanyunshu114-byte/antigravity-observer)，保留了[上游 MIT 许可证及版权声明](vendor/LICENSE)。
