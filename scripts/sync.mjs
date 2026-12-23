import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, rmSync } from 'node:fs'
const local = new URL('../web/', import.meta.url)
const ui = existsSync(new URL('package.json', local))
  ? local
  : new URL('../../../qianduan/dsh-yinkai-web/', import.meta.url)
execFileSync('npm', ['run', 'build'], { cwd: ui, stdio: 'inherit' })
const dest = new URL('../public/web/', import.meta.url)
rmSync(dest, { recursive: true, force: true })
cpSync(new URL('dist/', ui), dest, { recursive: true })
