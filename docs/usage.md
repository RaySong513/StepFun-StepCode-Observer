# 挂件使用说明

[返回首页](../README.md)

## 使用挂件

| 操作 | 功能 |
| --- | --- |
| 左键点击角色 | 依次切换余额、随机台词和关闭气泡 |
| 拖动角色 | 调整位置，靠近窗口边缘自动贴边 |
| 右键点击角色 | 查看当前会话、模型、上下文占用、轮次、累计 Token、缓存命中率与余额 |
| 上下文深度观察窗口 | 独立切换会话，查看 Token 分桶、工具调用、失败次数和文件路径 |
| 挂件设置 | 配置接口与密钥，调整大小、透明度、气泡、台词和音效 |

无需密钥即可观察会话。挂件每 1.5 秒从 StepCode 本地服务增量读取活动会话；上下文占用反映当前窗口，其余 Token 指标按会话累计，缓存命中率为缓存读取量除以总输入量。文件统计基于 `read_file`、`write_file`、`edit_file` 与 `apply_patch` 调用，不解析终端命令内部的读写。

## 交互音效

内置原创「冰蓝泡泡」音效，覆盖按下、松开、贴边、三连点 4 种互动反馈，以及开始思考、等待确认、完成、失败 4 种会话提示。

在「挂件设置」中可调节音量、静音、单独开关「会话提示」，或点击 ▶ 逐项试听（试听沿用当前音量，不会改变静音状态）。

## 配置余额

1. 右键角色 → 打开「挂件设置」。
2. 填入 HTTPS 余额查询地址（如 `https://api.example.com/usage`）和单行 API 密钥（不带 `Bearer` 前缀）。
3. 点击「保存」或按回车，输入框会自动清空并立即查询余额；修改地址时需重新输入密钥。

**接口约定**：挂件发送 HTTPS GET 请求并在 `Authorization` 头携带 Bearer 密钥（不跟随重定向；自动查询缓存 60 秒，手动刷新跳过缓存），不会上传对话或文件路径。返回 JSON 示例（无限额度时设 `unlimited: true` 并省略 `total`）：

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

**本机存储**：配置保存在 `~/.config/stepseis-observer/config.json`（macOS / Linux 权限 `0600`），卸载时保留。配置文件不存在时，也可通过同时设置环境变量 `STEPSEIS_API_URL` 与 `STEPSEIS_API_KEY` 提供。

## 费用怎么算

挂件取开轮前 90 秒内的账户用量快照，在本轮结束后重新查询并计算差额，气泡同时显示本轮 Token 与缓存量。

| 气泡提示 | 含义 |
| --- | --- |
| 本轮消耗（估算） | 请求次数与 Token 增量均与本轮匹配 |
| 同期账户增量 | 账户用量有变化，但可能混入并发请求 |
| 待结算 | 入账存在延迟，最多自动重查三次 |
| 无起始余额 / 计费信息已变更 | 缺少前置快照，或密钥、周期、币种发生变化 |

并发请求或延迟入账可能影响单轮估算，仅供参考。

## 恢复与排查

- **自定义安装目录**：在命令末尾加 `--app "应用目录"`（macOS 指向 `StepCode.app`，Windows/Linux 指向包含 `resources` 的目录）。
- **升级与覆盖**：macOS 升级 StepCode 本体前，先运行 `uninstall` 恢复官方签名，升级完成后再运行 `update` 或 `install` 重新注入即可（支持 1.1.1 / 1.1.2 及后续结构兼容版本）。
- **备份与回滚**：原版备份保存在 `app.asar` 同级的 `.stepcode-antigravity-observer-backup`，安装或卸载异常时会自动回滚。如遇意外中断，可保留该备份目录或直接重装原版 StepCode 恢复。
- **反馈问题**：欢迎在 Issues 中附上系统、版本号与报错信息（注意隐去密钥等个人信息）。

## 本地构建

```bash
npm ci
npm test
npm run check:release
```

使用生成的本地包运行（将 `--help` 替换为 `doctor` / `install` / `update` / `uninstall`）：

```bash
npx --offline --yes --package=./stepfun-observer-0.4.6.tgz stepfun-observer --help
```
