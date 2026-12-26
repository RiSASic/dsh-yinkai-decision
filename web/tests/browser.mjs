import { build } from 'esbuild'
import { existsSync, mkdtempSync, rmSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
const backend = existsSync(new URL('../../dist/adapters/dsh/runtime.js', import.meta.url))
  ? new URL('../../', import.meta.url)
  : new URL('../../../houduan/dsh-yinkai-decision/', import.meta.url)
const { runtime } = await import(new URL('dist/adapters/dsh/runtime.js', backend).href)
const { serve } = await import(new URL('dist/adapters/http/server.js', backend).href)

const dataDir = mkdtempSync(join(tmpdir(), 'yk-slot-'))
const { engine, env } = runtime(
  {
    sessionQuery: {
      listSessions: async () => [{ header: { id: 'demo-1', createdAt: 1 } }],
      readTitle: async () => '设备选型',
      readSurface: async () => ({
        events: [
          {
            type: 'user/message',
            data: { source: { kind: 'user' }, content: [{ type: 'text', text: '设备选型，购置预算12000元' }] },
          },
          {
            type: 'assistant/message',
            data: { message: { content: [{ type: 'text', text: '建议先借用' }] } },
          },
        ],
      }),
    },
    llm: { listProviders: () => [{ id: 'test' }], listModels: () => [{ id: 'demo' }] },
  },
  { dataDir, native: true },
  60,
)

let route
const app = await serve(engine, 0, env, {
  register(handler) {
    route = handler
    return () => {}
  },
  admit: () => true,
})

const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html;charset=utf-8')
    res.end('<style>body{margin:0}</style><div id="main" style="height:100vh"></div>')
  } else if (req.url === '/favicon.ico') res.writeHead(204).end()
  else route(req, res, {})
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})

async function checkGeometry(p, width, label) {
  const result = await p.evaluate((vw) => {
    const host = document.querySelector('#main > div')
    const root = host?.shadowRoot
    if (!root) return { ok: false, reason: 'missing shadowRoot' }
    const issues = []
    if (document.documentElement.scrollWidth > vw + 1) {
      issues.push(`page horizontal overflow: ${document.documentElement.scrollWidth} > ${vw}`)
    }
    const headerBtns = [...root.querySelectorAll('.yk-header button, .yk-header select')]
    for (const el of headerBtns) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > vw + 2) {
        issues.push(`header element clipped: ${el.textContent?.trim()} right=${r.right.toFixed(1)}`)
      }
    }
    const main = root.querySelector('.yk-body > main')
    const mainRect = main?.getBoundingClientRect()
    if (mainRect) {
      const bubbles = [...root.querySelectorAll('.bubble, .decision-card, .clarify-card')]
      for (const b of bubbles) {
        const br = b.getBoundingClientRect()
        if (br.width > 0 && br.right > mainRect.right + 2) {
          issues.push(`chat card clipped right: ${br.right.toFixed(1)} > main ${mainRect.right.toFixed(1)}`)
        }
      }
    }
    const drawer = root.querySelector('.drawer-panel')
    if (drawer) {
      const dr = drawer.getBoundingClientRect()
      if (dr.right > vw + 2) issues.push(`drawer clipped right: ${dr.right.toFixed(1)} > ${vw}`)
      const headBtns = [...drawer.querySelectorAll('.drawer-actions button')]
      for (let i = 1; i < headBtns.length; i++) {
        const prev = headBtns[i - 1].getBoundingClientRect()
        const curr = headBtns[i].getBoundingClientRect()
        if (prev.right > curr.left + 0.5) {
          issues.push(`drawer header buttons overlap: ${prev.right.toFixed(1)} > ${curr.left.toFixed(1)}`)
        }
      }
    }
    return { ok: issues.length === 0, issues }
  }, width)
  assert.equal(result.ok, true, `[${label} @ ${width}px] layout issues: ${JSON.stringify(result.issues)}`)
}

async function checkNoTechnicalLeak(p, label) {
  const leaked = await p.evaluate(() => {
    const host = document.querySelector('#main > div')
    const text = host?.shadowRoot?.textContent ?? document.body.textContent ?? ''
    const forbidden = [
      /rawText\./,
      /\bobjectiveFacts\b/,
      /\bvalueConstraints\b/,
      /\bchairpersonSeal\b/,
      /\bDEFERRED\b/,
      /\bADOPTED\b/,
      /\bVETO_OVERRIDDEN\b/,
      /\bNEED_FACT\b/,
      /\bPENDING\b/,
      /\[匿名\]/,
    ]
    return forbidden.filter((re) => re.test(text)).map((re) => String(re))
  })
  assert.deepEqual(leaked, [], `[${label}] technical tokens leaked: ${leaked.join(', ')}`)
}

try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  p.setDefaultTimeout(20000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()

  const url = 'http://127.0.0.1:' + server.address().port
  p.on('response', (r) => {
    if (r.status() >= 400) console.error(r.status(), r.url())
  })
  await p.goto(url)

  const bundle = await build({
    stdin: {
      contents:
        "window.React=require('react');window.root=require('react-dom/client').createRoot(document.querySelector('#main'))",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
  })
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  await p.evaluate(() => {
    window.items = {}
    window.__ModuleLoader__ = {
      load({ id, factory }) {
        if (id !== 'dsh-yinkai-decision') throw Error(id)
        factory(() => React).apply({
          effect: (f) => f(),
          slots: {
            inject: (_, f) => f(),
            register: (opts, comp) => {
              items[opts.name] = { opts, comp }
              return () => {
                delete items[opts.name]
              }
            },
          },
        })
      },
    }
    window.mount = (k) => root.render(React.createElement(items[k].comp))
  })
  await p.addScriptTag({ path: process.env.YK_CLIENT || 'dist/client.js' })
  assert.deepEqual(
    await p.evaluate(() => [
      items['sidebar.panellist'].opts.label(),
      items['settings.section'].opts.label(),
      items['sidebar.panellist'].opts.id === items.main.opts.key,
    ]),
    ['Yinkai决策', 'Yinkai决策设置', true],
  )

  // 1. Settings panel verification
  await p.evaluate(() => mount('settings.section'))
  await p.getByText('组件状态 · v'+JSON.parse(readFileSync('package.json','utf8')).version).waitFor()
  await click('董事会风格')
  await p.getByText('已保存', { exact: true }).waitFor()
  await click('现代智囊')
  await click('模型')
  assert.equal(await p.locator('.prefs section').count(), 9)
  await p.locator('.prefs select').first().selectOption({ index: 1 })
  await p.getByText('已保存', { exact: true }).waitFor()
  assert.equal(
    (await (await fetch(url + '/yinkai/api/settings')).json()).value.bindings.moderator.primary.model,
    'demo',
  )
  await click('全部沿用当前默认模型')
  await click('顾问设定')
  await p.getByRole('heading', { name: '底线合规顾问' }).waitFor()
  await click('+ 新增自定义顾问')
  await p.getByText('已保存', { exact: true }).waitFor()
  await click('删除自定义席位')
  await p.getByText('已保存', { exact: true }).waitFor()
  await click('联动')
  await p.getByText(/未检测到 MAGI/).waitFor()
  await click('规程与文书')
  await p.getByText(/Token 预算超限策略/).waitFor()
  await p.getByText(/正式决策文书抬头/).waitFor()

  // 2. Real L1 Case: 「吃饭与否（下午4:40下课，6:30上课，来回宿舍各半小时）」
  await p.evaluate(() => mount('main'))
  await p.getByText('一键填入示例议案').waitFor()
  await p.setViewportSize({ width: 1440, height: 920 })

  await p.getByPlaceholder('这次需要决定什么？').fill('吃饭与否（下午4:40下课，6:30上课，来回宿舍各半小时）')
  await p
    .getByPlaceholder(/每行一项/)
    .fill('下午4:40下课，晚上6:30上课，来回宿舍单程各半小时（往返合计1小时）。')
  await p.getByPlaceholder(/描述你当前考虑的几个选择/).fill('纠结回宿舍吃晚饭、在教学楼附近吃简餐，还是撑到8点下课再吃。')
  await p.getByPlaceholder(/这次决定你最看重的结果/).fill('6:30上课绝不迟到，晚课保持精力不犯困，尽量少折腾。')
  await p.getByPlaceholder(/如果现在立刻做决定/).fill('直觉想回宿舍吃正餐，但担心赶路太累。')

  // Select L1 -> assert research switch defaults to 「不需要调研」
  await p.getByRole('button', { name: /轻决策/ }).click()
  const offSelected = await p.getByRole('button', { name: '不需要调研', exact: true }).evaluate((el) =>
    el.classList.contains('selected'),
  )
  assert.equal(offSelected, true, 'L1 should default researchMode to 不需要调研')
  await p.screenshot({ path: '/tmp/yk-v22-new.png' })

  await click('封存预判并提交议案')

  // Assert proactive ClarifyCard appears with quick option pill chips
  await p.getByText(/主动追问/).waitFor()
  await checkNoTechnicalLeak(p, 'meal-clarify')
  await p.screenshot({ path: '/tmp/yk-v22-clarify.png' })

  // Click one pill option per question
  await p.getByRole('button', { name: /步行 5 分钟内有食堂/ }).click()
  await p.getByRole('button', { name: /已经有点饿了/ }).click()
  await p.getByRole('button', { name: /不需要回宿舍/ }).click()
  await p.getByRole('button', { name: /提交补充并继续/ }).click()

  // Proposal confirmation drawer appears -> confirm
  await click('确认生效')

  // Wait for DecisionSummaryCard to appear directly in chat (L1 fast-track + research off!)
  await p.getByText(/推荐方案一：课前校内就近吃简餐/).waitFor()
  await p.getByText(/已跳过外部调研/).waitFor()
  await checkNoTechnicalLeak(p, 'meal-conclusion')

  // Verify skipped stage in top progress bar has '已跳过' and NO green check
  const skippedBadgeOk = await p.evaluate(() => {
    const root = document.querySelector('#main > div').shadowRoot
    const steps = [...root.querySelectorAll('.step-item')]
    const resStep = steps.find((el) => el.textContent.includes('外部调研'))
    return !!resStep && resStep.classList.contains('skipped') && !resStep.classList.contains('completed')
  })
  assert.equal(skippedBadgeOk, true, 'Skipped research stage must be marked skipped, never completed')

  await p.screenshot({ path: '/tmp/yk-v22-conclusion.png' })

  // 3. Responsive Layout & Zero-Clipping check at 1280px, 1440px, 1600px WITH right drawer open
  await click('方案演进')
  for (const w of [1280, 1440, 1600]) {
    await p.setViewportSize({ width: w, height: 900 })
    await p.waitForTimeout(150)
    await checkGeometry(p, w, 'drawer-diff')
    await p.screenshot({ path: `/tmp/yk-v22-${w}-drawer.png` })
  }
  await click('关闭')

  // Open Finalize drawer and test 1280px + unseal
  await p.setViewportSize({ width: 1280, height: 900 })
  await click('揭封与终审')
  await checkGeometry(p, 1280, 'drawer-final')
  await checkNoTechnicalLeak(p, 'drawer-final')
  await click('揭封会前主观预判')
  await p.getByText(/直觉想回宿舍吃正餐/).waitFor()
  await click('关闭')

  // Adopt directly from the pinned DecisionSummaryCard!
  await p.setViewportSize({ width: 1440, height: 920 })
  await click('采纳该方案')
  await click('确认并归档')
  await p.getByText(/已归档 · 按建议执行/).waitFor()

  // 4. Test Exports, Materials, Archive & Lifecycle (existing v2.1 coverage)
  await click('揭封与终审')
  await click('导出正式决策文书')
  const sample = process.env.YK_SAMPLE
  if (sample) mkdirSync(sample, { recursive: true })
  for (const fmt of ['json', 'html', 'md']) {
    const [file] = await Promise.all([
      p.waitForEvent('download'),
      p.locator('a[download][href$="=' + fmt + '"]').click(),
    ])
    const raw = readFileSync(await file.path(), 'utf8')
    if (fmt === 'json') assert(JSON.parse(raw).history.length > 10)
    else {
      assert(raw.includes('用户决定文件'))
      assert(!/\b(DEFERRED|ADOPTED|BLOCK|HOLD)\b/.test(raw))
      if (sample) await file.saveAs(resolve(sample, '吃饭与否决策.' + fmt))
    }
  }
  await click('关闭')

  await click('历史档案')
  await checkNoTechnicalLeak(p, 'archive')
  await p.locator('.record').first().click()
  await p.getByText('六维复盘', { exact: true }).first().waitFor()
  for (const box of await p.locator('aside textarea[required]').all()) await box.fill('复盘：按校内简餐执行非常从容')
  await click('保存复盘')
  await p.locator('.record').first().getByText('已复盘').waitFor()

  const originalId = engine.store.listSessions()[0].sessionId
  await p.getByPlaceholder('分类名称').fill('日常安排')
  await click('新增分类')
  await p.getByRole('button', { name: '日常安排', exact: true }).waitFor()
  await p.locator('.record').first().click()
  await p.getByText('编辑决策与执行情况').click()
  await p.locator('[name=categoryId]').selectOption({ label: '日常安排' })
  await p.locator('[name=executionStatus]').selectOption('COMPLETED')
  await p.locator('[name=executionNotes]').fill('18:05到教室，完全不饿')
  await p.locator('[name=tags]').fill('校园,时间管理')
  await click('保存变更')
  await p.locator('.record').getByText(/已完成/).waitFor()

  // Test DSH conversation import & file upload on NewSessionView
  await click('新建议案')
  await p.getByText(/从外部导入素材/).click()
  await click('从 DSH 对话导入初版方案')
  await p.getByLabel('选择对话').selectOption('demo-1')
  await click('由主持人提炼为初版方案')
  await p.getByText(/已回填公开栏/).waitFor()
  assert((await p.getByPlaceholder('这次需要决定什么？').inputValue()).includes('设备选型'))

  // Clean up test record via UI delete
  await click('历史档案')
  await p.locator('.record').first().click()
  await p.getByText('编辑决策与执行情况').click()
  await click('删除决策')
  await click('确认永久删除')
  await p.getByText(/完成终审并登记执行决定/).waitFor()
  assert.throws(() => engine.store.get(originalId))

  assert.deepEqual(
    errors.filter((x) => !x.includes('sandboxed')),
    [],
  )

  if (sample) {
    await p.goto(pathToFileURL(resolve(sample, '吃饭与否决策.html')).href)
    await p.pdf({
      path: resolve(sample, '吃饭与否决策.pdf'),
      format: 'A4',
      preferCSSPageSize: true,
      printBackground: true,
    })
  }
  console.log('Yinkai native client, L1 meal clarify->conclusion E2E, 1280/1440/1600 layout & zero-leak passed')
} finally {
  await browser.close()
  await app.close()
  server.close()
  rmSync(dataDir, { recursive: true, force: true })
}
