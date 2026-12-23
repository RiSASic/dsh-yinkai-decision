import { useEffect, useState } from 'react'
import type { Preferences as P } from '@yinkai/core/preferences'
import { api } from './state'
import { download } from './library'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
type Props = { p: P; patch: (v: Partial<P>) => void }
export function Identity({ p, patch, defaults }: Props & { defaults: P }) {
  const i = p.identity
  const titles = {
    userName: '我的名字',
    userTitle: '我的头衔',
    moderatorTitle: '主持称谓',
    researcherTitle: '调研称谓',
    memberRoleTitle: '席位称谓',
    groupTitle: '集体称谓',
  }
  return (
    <section>
      <h3>身份与称谓</h3>
      <div className="row">
        <button onClick={() => patch({ identity: { ...defaults.identity, userName: i.userName } })}>
          现代智囊
        </button>
        <button
          onClick={() =>
            patch({
              identity: {
                ...i,
                userTitle: '主席',
                moderatorTitle: '会议秘书',
                researcherTitle: '调研员',
                memberRoleTitle: '董事',
                groupTitle: '董事会',
              },
            })
          }
        >
          董事会风格
        </button>
        <button onClick={() => patch({ identity: defaults.identity })}>清空头衔自定义</button>
      </div>
      <div className="fields">
        {(Object.keys(titles) as (keyof typeof i)[]).map((k) => (
          <label key={k}>
            {titles[k]}
            <input
              value={i[k]}
              maxLength={60}
              placeholder={k === 'userName' ? '用户' : '自定义称谓'}
              onChange={(e) => patch({ identity: { ...i, [k]: e.target.value } })}
            />
          </label>
        ))}
      </div>
      <p>
        显示为 {[i.userName, i.userTitle].filter(Boolean).join(' · ') || '用户'}　/　{i.moderatorTitle}
        　/　{i.groupTitle}
      </p>
    </section>
  )
}
export function Documents({ p, patch }: Props) {
  const d = p.document,
    [defaults, D] = useState({ html: '', md: '', guide: '' }),
    [format, F] = useState<'html' | 'md'>('html'),
    [result, R] = useState(''),
    [msg, M] = useState('')
  useEffect(() => {
    api<typeof defaults>('templates')
      .then(D)
      .catch((e) => M(String(e)))
  }, [])
  const update = (v: Partial<typeof d>) => {
    patch({ document: { ...d, ...v } })
    R('')
  }
  async function preview(f: 'html' | 'md', source: string, save = false) {
    try {
      if (save && !source.trim()) throw Error('空模板')
      const r = await api<{ result: string }>('templates', { format: f, source })
      if (save) update({ [f]: source })
      F(f)
      R(r.result)
      M(save ? '语法已验证，正在保存' : '示例预览')
    } catch {
      M('模板无效，请核对变量、块闭合、长度和允许的标签。')
    }
  }
  return (
    <section>
      <h3>正式文书与排版</h3>
      <label>
        落款署名
        <input
          value={d.signature}
          placeholder="默认沿用个人称谓"
          onChange={(e) => update({ signature: e.target.value })}
        />
      </label>
      {(['cost', 'discussion', 'review'] as const).map((k, j) => (
        <label key={k} className="setting">
          {['输出费用与模型明细', '摘录核心交锋', '附带六维复盘表'][j]}
          <input type="checkbox" checked={d[k]} onChange={(e) => update({ [k]: e.target.checked })} />
        </label>
      ))}
      <div className="row">
        {(['html', 'md'] as const).map((k) => (
          <button
            key={k}
            className={k === format ? 'selected' : ''}
            onClick={() => {
              F(k)
              R('')
            }}
          >
            {k.toUpperCase()} · {d[k] ? '自定义' : '内置'}
          </button>
        ))}
      </div>
      <label>
        上传自定义模板
        <input
          type="file"
          accept=".html,.md"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) await preview(f.name.endsWith('.md') ? 'md' : 'html', await f.text(), true)
            e.target.value = ''
          }}
        />
      </label>
      <div className="row">
        <button
          disabled={!defaults[format]}
          onClick={() => download('default-dossier.' + format, defaults[format])}
        >
          下载默认模板
        </button>
        <button
          onClick={() => {
            update({ html: '', md: '' })
            M('已恢复默认模板')
          }}
        >
          一键恢复内置默认模板
        </button>
        <button onClick={() => preview(format, d[format])}>用示例数据预览效果</button>
      </div>
      <details>
        <summary>查看模板变量说明</summary>
        <pre>{defaults.guide}</pre>
      </details>
      <p>{msg}</p>
      {result &&
        (format === 'html' ? (
          <iframe title="文书预览" sandbox="" srcDoc={result} width="100%" height="550" />
        ) : (
          <article>
            <Markdown remarkPlugins={[gfm]}>{result}</Markdown>
          </article>
        ))}
    </section>
  )
}
