import { homedir } from 'node:os'
import { join } from 'node:path'
import { prepareSeal } from './core/seal-vault.js'
if (process.stdin.isTTY) throw Error('请使用标准输入管道，避免在命令行中留下预判')
process.stdin.setEncoding('utf8')
let text = ''
for await (const chunk of process.stdin) text += chunk
console.log(prepareSeal(process.argv[2] ?? join(homedir(), '.dsh', 'yinkai'), text.trim()))
