#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { version } from './archive.js'
import { manage } from './installer.js'
import { locate } from './platform.js'

const usage = `StepFun Observer ${version}
stepfun-observer <doctor|install|update|uninstall> [--app <StepCode 应用目录>]`
if (process.platform === 'win32' || process.platform === 'linux') {
  const platform = process.platform === 'win32' ? 'Windows' : 'Linux'
  console.warn(`${platform} Beta · 尚未验证真实客户端，请保留原版安装程序`)
}
try {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { app: { type: 'string' }, help: { type: 'boolean', short: 'h' } } })
  const [action] = positionals
  if (values.help || !action) console.log(usage)
  else if (positionals.length !== 1 || !['doctor','install','update','uninstall'].includes(action) || values.app === '')
    throw Error(usage)
  else console.log(manage(locate(values.app), action))
} catch (error) {
  // Never print child-process output, absolute paths or the application source.
  const explain = (e: unknown) => e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) && e.constructor === Error && !('code' in e)
    ? e.message : '请检查应用路径、文件权限、备份及系统工具'
  console.error(explain(error), error instanceof Error && error.cause ? explain(error.cause) : '')
  process.exitCode = 1
}
