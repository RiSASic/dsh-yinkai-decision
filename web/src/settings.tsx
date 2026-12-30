import { seatName } from '@yinkai/core/methodology'
import { schedule, thresholds } from '@yinkai/core/charter-engine'
import { Identity, Documents } from './personal'
import { Snippets } from './library'
import { useEffect, useState, useRef } from 'react'
import { FolderOpen, Check } from 'lucide-react'
import { api } from './state'
import { BUDGET_POLICY_LABELS, TIER_LABELS } from './displayLabels'
import type { Preferences as P } from '@yinkai/core/preferences'
type Seat = keyof P['members']
type Route = { model: string; provider: string }
export type SettingsData = {
  defaults: P
  value: P
  host: boolean
  path: string
  framework: string
  methodology: Record<Seat, string[]>
  active: number
  tiers: Record<string, { total: number; pass: number; override: number }>
  catalog: { current: Route | null; providers: { name: string; id: string; models: string[] }[] }
  magi: { available: boolean; version?: string; stub?: boolean }
}
const tabs = ['常用 / 身份', '模型', '顾问设定', '联动', '规程与文书', '基础信息']
let queue = Promise.resolve()
function Toggle({ label, value, set }: { label: string; value: boolean; set: (v: boolean) => void }) {
  return (
    <label className="setting">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => set(e.target.checked)} />
    </label>
  )
}
export function Settings() {
  const [data, D] = useState<SettingsData>(),
    [tab, T] = useState(0),
    [msg, M] = useState('读取中…'),
    [show, S] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    queue
      .then(() => api<SettingsData>('settings'))
      .then((v) => {
        D(v)
        M('已读取')
      })
      .catch((e) => M(String(e)))
  }, [])
  if (!data) return <p>{msg}</p>
  const { value: p, methodology, catalog, magi, tiers, path } = data
  const seats = Object.keys(p.members) as Seat[]
  function patch(v: Partial<P>) {
    const next = { ...p, ...v },
      id = ++seq.current
    D({ ...data!, value: next })
    M('保存中…')
    queue = queue
      .then(async () => {
        if (seq.current !== id) return
        await api('settings', next)
        if (seq.current === id) {
          M('已保存')
          window.dispatchEvent(new Event('yk-settings'))
        }
      })
      .catch((e) => M('未保存 · ' + String(e)))
  }
  const defaults = data.defaults
  const name = (k: string) =>
    k === 'moderator'
      ? p.identity.moderatorTitle
      : k === 'researcher' || k === 'reverse'
        ? p.identity.researcherTitle + (k === 'reverse' ? ' · 反向' : ' · 正向')
        : seatName(k, p.members, p.identity)
  function remove(k: string) {
    const members = { ...p.members },
      bindings = { ...p.bindings }
    delete members[k]
    delete bindings[k]
    patch({ members, bindings, preferred: p.preferred.includes(k) ? defaults.preferred : p.preferred })
  }
  function add() {
    const k = 'custom_' + crypto.randomUUID()
    patch({
      members: {
        ...p.members,
        [k]: {
          ...defaults.members.innovative,
          name: '新' + p.identity.memberRoleTitle,
          label: '专项审视',
          description: '结合本领域的客观条件，评估方案是否可执行。',
          deliverable: '核验建议和替代方案',
          checklist: '成本、依赖、风险',
        },
      },
      bindings: { ...p.bindings, [k]: { primary: null, fallback: null, usdPerMillion: null } },
    })
  }
  const m = p.magiIntegration
  const link = (v: Partial<typeof m>) => patch({ magiIntegration: { ...m, ...v } })
  const list = catalog.providers.flatMap((a) => a.models.map((model) => ({ provider: a.id, model })))
  return (
    <div className="prefs">
      <div className="row spread">
        <h2>Yinkai决策设置</h2>
        <button
          onClick={async () => {
            try {
              const r = await api<{ opened: boolean }>('settings/open', {})
              S(!r.opened)
              M(r.opened ? '已请求系统打开' : '配置文件预览')
            } catch (e) {
              M(String(e))
            }
          }}
        >
          <FolderOpen />
          打开配置文件
        </button>
      </div>
      {show && (
        <details open>
          <summary>{path}</summary>
          <pre>{JSON.stringify(p, null, 2)}</pre>
        </details>
      )}
      <div className="row sub">
        {tabs.map((n, i) => (
          <button key={n} className={i === tab ? 'selected' : 'textBtn'} onClick={() => T(i)}>
            {n}
          </button>
        ))}
        <span className="right" role="status">
          {msg}
        </span>
      </div>
      {tab === 0 && (
        <>
          <section>
            <h3>组件状态 · v0.3.0-rc.2</h3>
            <p>
              {data.host ? 'DSH 宿主通道' : '独立调试'} · {data.active} 场运行中 ·{' '}
              {catalog.providers.length} 个提供商 · {list.length} 个模型
            </p>
            <p>{path}</p>
          </section>
          <Identity p={p} patch={patch} defaults={defaults} />
          <Toggle label="启用Yinkai决策" value={p.enabled} set={(enabled) => patch({ enabled })} />
          <label className="setting">
            默认会议档位
            <select value={p.tier} onChange={(e) => patch({ tier: e.target.value as P['tier'] })}>
              <option value="AUTO">自动</option>
              {Object.keys(tiers).map((k) => (
                <option key={k} value={k}>
                  {TIER_LABELS[k] ?? k}（{k}）
                </option>
              ))}
            </select>
          </label>
          <label className="setting">
            默认运行模式
            <select value={p.mode} onChange={(e) => patch({ mode: e.target.value as P['mode'] })}>
              <option value="AUTO_INTERRUPTIBLE">自动可中断</option>
              <option value="STEP_BY_STEP">逐帧步进</option>
            </select>
          </label>
          <Toggle
            label="Mock 演示模式 · 新会议使用模拟数据"
            value={p.mock}
            set={(mock) => patch({ mock })}
          />
        </>
      )}
      {tab === 1 && (
        <>
          <p>
            当前默认模型　
            {catalog.current ? [catalog.current.provider, catalog.current.model].join(' / ') : '未选择'}
            。Live 调用通过 DSH 计费，单价留空时仅计宿主返回的费用。
          </p>
          <button
            onClick={() =>
              patch({
                bindings: Object.fromEntries(
                  Object.keys(p.bindings).map((k) => [
                    k,
                    { primary: null, fallback: null, usdPerMillion: null },
                  ]),
                ) as P['bindings'],
              })
            }
          >
            <Check />
            全部沿用当前默认模型
          </button>
          {Object.entries(p.bindings).map(([k, b]) => {
            const update = (v: Partial<typeof b>) =>
              patch({ bindings: { ...p.bindings, [k]: { ...b, ...v } } })
            return (
              <section key={k}>
                <h3>{name(k)}</h3>
                <div className="fields">
                  {(['primary', 'fallback'] as const).map((f) => (
                    <label key={f}>
                      {f === 'primary' ? '主模型' : '备选模型'}
                      <select
                        value={JSON.stringify(b[f])}
                        onChange={(e) => update({ [f]: JSON.parse(e.target.value) })}
                      >
                        <option value="null">{f === 'primary' ? '沿用 DSH 默认' : '不启用'}</option>
                        {b[f] &&
                          !list.some(
                            (a) => a.model === b[f]?.model && a.provider === b[f]?.provider,
                          ) && <option value={JSON.stringify(b[f])}>{b[f]?.model}（目录不可用）</option>}
                        {list.map((a) => (
                          <option key={JSON.stringify(a)} value={JSON.stringify(a)}>
                            {a.provider} / {a.model}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    估价 USD / 百万 Token
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={b.usdPerMillion ?? ''}
                      onChange={(e) =>
                        update({ usdPerMillion: e.target.value === '' ? null : +e.target.value })
                      }
                    />
                  </label>
                </div>
              </section>
            )
          })}
        </>
      )}
      {tab === 2 && (
        <>
          <p>{data.framework}</p>
          <p>
            启用至少两席，保留红旗复核与提案能力。L1、L2 默认选 2、4 席，常驻及权限要求优先，L3
            全选。变更适用于新会议。
          </p>
          <div className="row">
            <button onClick={add}>+ 新增自定义顾问</button>
            <button
              onClick={() => {
                if (confirm('重置所有席位、偏好和席位模型？'))
                  patch({
                    members: defaults.members,
                    preferred: defaults.preferred,
                    bindings: {
                      ...defaults.bindings,
                      moderator: p.bindings.moderator,
                      researcher: p.bindings.researcher,
                      reverse: p.bindings.reverse,
                    },
                  })
              }}
            >
              一键恢复默认 6 席设定
            </button>
          </div>
          <div className="row">
            L2 优先席位（动态点将参考）
            {p.preferred.map((k, i) => (
              <select
                key={i}
                value={k}
                onChange={(e) =>
                  patch({
                    preferred: p.preferred.map((a, j) => (i === j ? (e.target.value as Seat) : a)),
                  })
                }
              >
                {seats.slice(2).map((v) => (
                  <option disabled={p.preferred[1 - i] === v} key={v} value={v}>
                    {name(v)}
                  </option>
                ))}
              </select>
            ))}
          </div>
          {seats.map((k) => {
            const a = p.members[k],
              update = (v: Partial<typeof a>) =>
                patch({ members: { ...p.members, [k]: { ...a, ...v } } })
            return (
              <section key={k}>
                <h3>{name(k)}</h3>
                <div className="fields">
                  {(['name', 'label', 'description', 'deliverable', 'checklist'] as const).map(
                    (f, j) => (
                      <label key={f}>
                        {['席位名称', '思维标签', '设定说明', '交付物', '审视清单'][j]}
                        <textarea
                          rows={j < 2 ? 1 : 4}
                          value={a[f]}
                          onChange={(e) => update({ [f]: e.target.value })}
                        />
                      </label>
                    ),
                  )}
                </div>
                <div className="fields">
                  {(['enabled', 'required', 'review', 'propose'] as const).map((f, j) => (
                    <Toggle
                      key={f}
                      label={['启用', '常驻必选', '红旗复核权', '允许提新方案'][j]}
                      value={a[f]}
                      set={(v) => update({ [f]: v })}
                    />
                  ))}
                </div>
                <div className="fields">
                  {(['primary', 'fallback'] as const).map((f) => (
                    <label key={f}>
                      {f === 'primary' ? '主模型' : '备选模型'}
                      <select
                        value={JSON.stringify(p.bindings[k][f])}
                        onChange={(e) =>
                          patch({
                            bindings: {
                              ...p.bindings,
                              [k]: { ...p.bindings[k], [f]: JSON.parse(e.target.value) },
                            },
                          })
                        }
                      >
                        <option value="null">{f === 'primary' ? 'DSH 默认' : '不启用'}</option>
                        {list.map((a) => (
                          <option key={JSON.stringify(a)} value={JSON.stringify(a)}>
                            {a.provider} / {a.model}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                {k.startsWith('custom_') && <button onClick={() => remove(k)}>删除自定义席位</button>}
                <label>
                  个人偏好补充
                  <textarea
                    maxLength={1200}
                    value={a.note}
                    onChange={(e) => update({ note: e.target.value })}
                  />
                </label>
                <div className="fields">
                  <label>
                    单次超时（毫秒）
                    <input
                      type="number"
                      min={1000}
                      max={300000}
                      value={a.timeoutMs || ''}
                      onChange={(e) => update({ timeoutMs: +e.target.value })}
                    />
                  </label>
                  <label>
                    重试次数
                    <select value={a.retries} onChange={(e) => update({ retries: +e.target.value })}>
                      {[0, 1, 2].map((i) => (
                        <option key={i}>{i}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
            )
          })}
        </>
      )}
      {tab === 3 && (
        <>
          <section>
            <h3>
              {magi.available
                ? '已检测到 MAGI 三贤人 · ' +
                  (magi.version ?? 'API 1') +
                  (magi.stub ? ' · 模拟通道' : ' · 可联动')
                : '未检测到 MAGI 插件，联动不可用'}
            </h3>
            <p>发送问题、精简目标、约束与候选方案。裁断作为专项证据，不增加表决票。Mock 会话仅允许模拟裁断。</p>
          </section>
          <Identity p={p} patch={patch} defaults={defaults} />
          <Toggle label="启用 MAGI 三贤人联动" value={m.enabled} set={(enabled) => link({ enabled })} />
          <Toggle
            label={'允许' + p.identity.moderatorTitle + '自动提请一次'}
            value={m.autoTriggerOnBinaryDispute}
            set={(autoTriggerOnBinaryDispute) => link({ autoTriggerOnBinaryDispute })}
          />
          <Toggle label="未解除的高危红线或待核查项" value={m.risk} set={(risk) => link({ risk })} />
          <Toggle label="二元前提或当前方案可行性" value={m.binary} set={(binary) => link({ binary })} />
          <label className="setting">
            单次会议调用上限
            <input
              type="number"
              min={1}
              max={10}
              value={m.limit || ''}
              onChange={(e) => link({ limit: +e.target.value })}
            />
          </label>
        </>
      )}
      {tab === 5 && <Snippets />}
      {tab === 4 && (
        <>
          <section>
            <h3>Token 预算超限策略</h3>
            <p>默认仅做温和提醒、绝不中途掐断决策结论；如需严格控费，可切换为「超限前暂停询问是否继续」。</p>
            <label className="setting">
              <span>超出提醒阈值时</span>
              <select
                value={p.budgetPolicy ?? 'soft_warn'}
                onChange={(e) => patch({ budgetPolicy: e.target.value as P['budgetPolicy'] })}
              >
                {(['soft_warn', 'pause_before_exceed'] as const).map((k) => (
                  <option key={k} value={k}>
                    {BUDGET_POLICY_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </section>
          {(['L1', 'L2', 'L3'] as const).map((k) => (
            <section key={k}>
              <h3>
                {TIER_LABELS[k]}（{k}） ·{' '}
                {(() => {
                  try {
                    const t = thresholds(schedule(k, p.preferred, p.members).length)
                    return (
                      '应到 ' + t.total + ' 人，' + t.pass + ' 票通过，' + t.override + ' 票锁定'
                    )
                  } catch {
                    return '请检查席位权限'
                  }
                })()}
              </h3>
              <div className="fields">
                {(['tokens', 'seconds'] as const).map((f) => (
                  <label key={f}>
                    {f === 'tokens' ? 'Token 提醒阈值' : '单波次时间上限（秒）'}
                    <input
                      type="number"
                      min={1}
                      value={p[f][k] || ''}
                      onChange={(e) => patch({ [f]: { ...p[f], [k]: +e.target.value } })}
                    />
                  </label>
                ))}
              </div>
            </section>
          ))}
          <label>
            正式决策文书抬头
            <input
              maxLength={80}
              value={p.heading}
              onChange={(e) => patch({ heading: e.target.value })}
            />
          </label>
          <label>
            编号前缀（字母、数字、短横线或下划线）
            <input maxLength={24} value={p.prefix} onChange={(e) => patch({ prefix: e.target.value })} />
          </label>
          <Documents p={p} patch={patch} />
        </>
      )}
    </div>
  )
}
