import { setTimeout as delay } from 'node:timers/promises'
import { Router, type Transport } from '../../core/router.js'
import type { Config, Draft, Flag } from '../../core/types.js'
import { seats, type Seat } from '../../core/methodology.js'

const lenses: Record<Seat, string[]> = {
  dialectical: [
    '收益与切换成本',
    '效率提升是否足以抵消磨合时间？',
    '先记录现有流程耗时，再用同一任务做对照。',
  ],
  rules_bottomline: [
    '可逆性与承诺',
    '退出时能否收回未使用的预算？',
    '不签长约，预先确认退出条款并备份原始资料。',
  ],
  strategic: ['机会成本', '三个月后这项投入仍值得优先吗？', '每月复核目标，保留其他路径的时间窗口。'],
  systemic: ['资源耦合', '迁移、学习与维护成本由谁承担？', '将学习和维护一并计入每周工时。'],
  historical: ['既往偏差', '上次类似尝试为何中断？', '复用已有记录，单独追踪新鲜感消退后的使用频率。'],
  innovative: ['替代路径', '能否先用现有资源完成最小测试？', '先借用或短租，用一次完整交付检验需求。'],
}

const mealLenses: Record<Seat, string[]> = {
  dialectical: [
    '时间充裕度与体感精力权衡',
    '来回宿舍 1 小时把 110 分钟间隙切得太碎，换来的正餐体验是否值得赶路疲劳？',
    '优先在教学楼周边 10 分钟内解决热食简餐，把剩余 50 分钟留给休息与预习。',
  ],
  rules_bottomline: [
    '不迟到与低血糖双底线',
    '6:30 上课是硬死线，空腹听课到 8 点又容易注意力涣散，两头都不能失守。',
    '严守 18:10 前到教室底线，放弃往返宿舍，采用校内就近热餐或自带能量补给。',
  ],
  strategic: [
    '晚课专注力投资回报',
    '两小时晚课的听课效率比省一顿简餐费重要得多。',
    '把晚间精力投入最大化，课前补齐碳水与蛋白质。',
  ],
  systemic: [
    '动线与后续晚间节律',
    '来回奔波叠加排队风险，容易引发连锁迟到和情绪焦躁。',
    '减少无效折返，把食堂/便利店就餐嵌入下课动线。',
  ],
  historical: [
    '同类课间折返教训',
    '过往课间回宿舍常因洗漱或躺平超支 15 分钟，最后一路狂奔。',
    '避免进宿舍触发惯性拖延，留在学习区完成补给。',
  ],
  innovative: [
    '低摩擦第三条路',
    '不必在「回宿舍吃正餐」和「饿到八点」里二选一。',
    '用手机提前点好教学楼旁热食自提，下课顺路拿，15 分钟吃完还能小憩。',
  ],
}

function sample(track: string) {
  const key = track.startsWith('反向') ? '反向' : track.startsWith('定向') ? '补查' : '正向'
  return {
    source: '模拟记录 · ' + key,
    originalExcerpt: {
      正向: '同类试行先记录 3 次基线，再用 7 天比较同类任务的中位耗时。',
      反向: '一次性承诺会增加退出成本，首周体验未计入长期维护。',
      补查: '试行仅用现有资源，不产生订阅或自动续费，原流程保留至验收。',
    }[key],
  }
}

function isMealCase(text: string) {
  return /吃饭|晚饭|晚餐|下课|宿舍|食堂|教室/.test(text)
}

export function simulation(cfg: Config, defaultMock: boolean, ms = 530) {
  const transport: Transport = async ({ role, task, user, signal, system }) => {
    const i = seats.indexOf(role as Seat)
    await delay(ms + Math.max(i, 0) * Math.round(ms / 6), undefined, { signal })
    const d = JSON.parse(
      user
        .split('\n')[0]
        .replaceAll('&quot;', '"')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&'),
    )
    const allText = JSON.stringify(d)
    const meal = isMealCase(allText)
    const raw = String(d.用户原文 ?? d.rawText ?? '')
      .replace(/^(我觉得|我认为|我建议|我想)/, '')
      .trim()
    const edit = d.修改意见 || d.edit ? '；修订要求：' + (d.修改意见 ?? d.edit) : ''
    const standard = {
      standardizedText: raw + edit,
      diffNotes: edit ? '已纳入你的修订要求。' : '已去除主观语气，保留清晰可验证的要点。',
    }
    const peer = Object.keys(d.pool ?? d.context?.pool ?? {}).find((a) => a !== d.self)
    const [angle, doubt, method] = (meal ? mealLenses : lenses)[role as Seat] ?? [
      '专项审视',
      '本次方案如何验证实际效果？',
      '用最小代价验证关键假设，并保留随时回退的退路。',
    ]
    const note = d.notes?.at(-1) ?? ''
    const availableEvIds = [...user.matchAll(/id="([EHFC]-\d+|MAGI-\d+)"/g)].map((m) => m[1])
    let out: unknown
    switch (task) {
      case 'CLARIFY': {
        const round = Number(d.当前追问轮次 ?? 1)
        const factsStr = String(d.背景与事实 ?? '')
        if (round > 1 || (d.已补充回答 && d.已补充回答.length > 0)) {
          out = {
            needClarify: false,
            summary: '关键信息已补充完整，可以直接整理清晰方案并进入顾问讨论。',
            questions: [],
          }
          break
        }
        if (meal) {
          out = {
            needClarify: true,
            summary: '你目前的时间空隙约 1 小时 50 分钟，但往返宿舍就要占去 1 小时。再确认 3 个现场细节，顾问就能给出最顺手的安排：',
            questions: [
              {
                id: 'q1',
                question: '教室附近有食堂或便利店吗？最快多久能吃上？',
                options: [
                  '步行 5 分钟内有食堂/简餐，15 分钟可搞定',
                  '附近只有便利店/面包房，买点垫肚子很快',
                  '教学楼偏僻，周围基本没吃的',
                ],
                allowCustom: true,
              },
              {
                id: 'q2',
                question: '现在饥饿感与精力状态怎么样？晚课大概几点结束？',
                options: [
                  '已经有点饿了，晚课到 8:30 左右',
                  '目前不怎么饿，能撑到 8:00 下课再吃',
                  '有点犯困，想顺便歇 20 分钟回血',
                ],
                allowCustom: true,
              },
              {
                id: 'q3',
                question: '除了吃饭，回宿舍还有必须拿的东西吗？（如电脑、教材、充电器）',
                options: [
                  '不需要回宿舍，上课物品都带着',
                  '需要回去拿教材/设备',
                  '想回去顺便洗把脸换衣服',
                ],
                allowCustom: true,
              },
            ],
          }
        } else if (factsStr.length < 40 && !factsStr.includes('每周')) {
          out = {
            needClarify: false,
            summary: '基础信息已具备，直接进入立案整理。',
            questions: [],
          }
        } else {
          out = {
            needClarify: true,
            summary: '为了避免顾问空泛讨论，先快速确认 2 个直接影响结论的边界条件：',
            questions: [
              {
                id: 'q1',
                question: '这件事如果先做小范围试错，你可以接受的最长试错周期是多久？',
                options: ['3–7 天快速验证', '2 周到一个月观察', '没法试错，必须一次定下来'],
                allowCustom: true,
              },
              {
                id: 'q2',
                question: '如果最终效果不如预期，你最不能接受哪一项损失？',
                options: ['金钱预算白花', '浪费时间精力', '影响既有工作/学习进度'],
                allowCustom: true,
              },
            ],
          }
        }
        break
      }
      case 'PROPOSAL': {
        const facts = String(d.背景与事实 ?? '')
        const values = String(d.目标与限制 ?? '')
        const goal = String(d.议案标题 || facts.split('\n')[0] || '明确最佳行动方案')
        const researchSetting = String(d.网络调研设置 ?? 'auto')
        const candidates = meal
          ? [
              '方案一：课前校内就近简餐，留出休息时间并 18:10 前进教室',
              '方案二：快速往返宿舍用餐后再赶回晚课',
              '方案三：课前先吃少量能量补给，晚上 8 点下课后吃正餐',
            ]
          : ['方案一：先用 7 天低成本小范围试行验证', '方案二：暂维持现状并在一个月后复评']
        const needsResearch =
          researchSetting === 'force'
            ? true
            : researchSetting === 'off'
              ? false
              : !meal
        const researchList = needsResearch
          ? ['核查成本、耗时与可行性基线', '排查常见踩坑与退出成本']
          : []
        const refIds = [...user.matchAll(/id="([HFC]-\d+)"/g)].map((m) => '[' + m[1] + ']').join(' ')
        out = {
          standardizedText:
            facts +
            (refIds ? '\n已引用前置材料：' + refIds : '') +
            '\n核心目标与限制：' +
            values +
            '\n待选方案：' +
            candidates.join('；') +
            edit,
          diffNotes:
            '已结合你的原始描述与补充信息，梳理出清晰的目标边界与编号方案。' +
            (needsResearch ? '' : '本议案属于个人行程/生活安排，已跳过外部网络调研。') +
            edit,
          goal,
          constraints: values,
          type: d.指定方案类型 ?? d.proposalType ?? 'SINGLE',
          tier: d.指定档位 ?? d.requestedTier ?? (meal ? 'L1' : 'L2'),
          nominees: system.match(/L2 优先考虑 ([a-z0-9_、-]+)，/)?.[1].split('、') ?? [
            'systemic',
            'innovative',
          ],
          candidates,
          research: researchList,
          needsResearch,
          researchReason: needsResearch
            ? '涉及外部方案对比，需要核实正反两方面公开参考。'
            : '属于个人时间与日常安排权衡，关键事实来自你本人，无需外部网络检索。',
        }
        break
      }
      case 'INTERVENTION':
        out = {
          ...standard,
          category: /^匿名观点/.test(raw)
            ? 'OPINION'
            : /事实|预算|限制|期限/.test(raw)
              ? 'FACT'
              : 'OPINION',
        }
        break
      case 'ANON_SPEECH':
        out = {
          ...standard,
          speech: {
            reply: '@' + peer + ' 请结合实际边界核对备选路线。',
            claim: standard.standardizedText,
            reason: '应将该补充条件纳入最终建议的落地方案中。',
          },
        }
        break
      case 'VETO_REASON':
        out = {
          ...standard,
          standardizedText: '需重新核验：' + standard.standardizedText,
          defects: [standard.standardizedText],
        }
        break
      case 'research': {
        const row = sample(d.track)
        out = {
          brief: d.track + ' · ' + row.originalExcerpt,
          evidence: [{ ...row, limitations: '演示数据，未经真实检索，不能据此执行。' }],
        }
        break
      }
      case 'anchor':
        out = { angle, keyDoubt: doubt, openQuestion: method }
        break
      case 'discuss':
        out = {
          reply: '@' + peer + ' ' + doubt,
          claim: method,
          reason: '围绕「' + angle + '」，优先选风险低、节奏从容且可落地执行的方案。',
          NEED_FACT: !meal && i === 1 ? '核实试行能否随时退出' : undefined,
        }
        break
      case 'plans': {
        const externalIds = availableEvIds.filter((x) => /^[HFC]-/.test(x))
        const eIds = availableEvIds.filter((x) => /^E-/.test(x))
        const idx = Math.max(0, i)
        const pickedCitations = [
          ...externalIds,
          ...(eIds.length >= 2
            ? [eIds[idx % eIds.length], eIds[(idx + 1) % eIds.length]]
            : eIds.length === 1
              ? [eIds[0]]
              : ['E-01']),
        ]
        out = {
          method,
          amendments: [method],
          citations: [...new Set(pickedCitations)],
          flags:
            i === 1
              ? [
                  {
                    level: 'WARN',
                    reason: meal
                      ? '若食堂高峰排队超过 15 分钟，应立刻改用便利店简餐，避免耽误 6:30 上课。'
                      : '短期样本可能高估长期收益，建议设定明确复核节点。',
                  },
                ]
              : [],
        }
        break
      }
      case 'draft': {
        const type: Draft['type'] = d.proposal.type
        const cands: string[] = d.proposal.candidates?.length
          ? d.proposal.candidates
          : ['方案一：先用 7 天小范围试行验证', '方案二：保持现状并在 30 天后重评']
        const revision = d.defects?.length
          ? '\n修补条款：针对「' + d.defects[0] + '」增加复核记录，未确认前停止投入。'
          : d.draft
            ? '\n复核结论：优先可逆稳妥路线，确保关键底线不失守。'
            : ''
        const items: Draft['items'] = [{ id: '方案一', content: cands[0].replace(/^方案一[：:]\s*/, ''), dependsOn: [] }]
        if (type !== 'SINGLE') {
          items.push({
            id: '方案二',
            content: (cands[1] ?? '保持现状并在 30 天后重评').replace(/^方案二[：:]\s*/, ''),
            dependsOn: type === 'CONDITIONAL' ? ['方案一'] : [],
          })
        }
        const diff = Object.keys(d.plans).map((a) => ({ change: d.plans[a].method, from: [a] }))
        const comments = Object.values((d.pool ?? {}) as Record<string, { claim: string }[]>)
          .flat()
          .filter(
            (x) =>
              x.claim &&
              !Object.values(lenses).some((v) => v.includes(x.claim)) &&
              !Object.values(mealLenses).some((v) => v.includes(x.claim)),
          )
          .map((x) => x.claim)
        if (meal) {
          out = {
            type,
            headline: '推荐方案一：课前校内就近吃简餐，留出 40 分钟休息，18:10 前从容进教室',
            actionSteps: [
              '16:40 下课后不回宿舍，直接前往教学楼旁食堂或便利店，17:10 前吃完热食简餐',
              '17:15–18:00 在教学楼自习室或安静角落趴休/整理笔记，恢复晚课精力',
              '18:10 前提前进入晚课教室就座，确保 18:30 上课绝不迟到',
              '20:00 下课后若仍有饥饿感，回宿舍途中顺手补一份清淡宵夜或水果',
            ],
            rationale:
              '两位顾问一致认为：往返宿舍就要消耗 60 分钟，把原本充裕的 110 分钟课间切得支离破碎，极易触发赶路焦虑和迟到风险；校内就近简餐既守住了不空腹、不迟到的双底线，又能省出宝贵的课前休整时间。',
            fallbackPlan:
              '若 16:55 发现食堂排队超过 15 分钟，立刻切换至方案三：在便利店买三明治/热饮先垫肚子，确保 18:10 进教室，等 20:00 下课后再吃热乎正餐。',
            items,
            diff,
            body: [
              '推荐方案一：课前校内就近吃简餐，18:10 前从容进教室。',
              '16:40 下课直接就近用餐（约 25 分钟），省去往返宿舍的 1 小时无效通勤；17:15–18:00 安心休整，18:10 进教室。',
              ...comments.map((v) => '纳入补充：' + v),
              note,
              revision,
            ]
              .filter(Boolean)
              .join('\n'),
            prerequisites: d.proposal.constraints || '教学楼附近可购得简餐或便携补给，且无需回宿舍取必备上课物品',
            acceptance: '18:10 前无压力到达教室，晚课全程精力稳定、无明显饥饿分心。',
            stopLoss: '若食堂排长队超过 15 分钟，立即改买便利店便携餐，严守 18:10 进教室底线。',
            prohibitions: ['不在未预留缓冲时间的情况下临时折返宿舍'],
            conflicts: [],
          }
        } else {
          out = {
            type,
            headline: '推荐方案一：先用 7 天低成本小范围试行，用真实对比数据再拍板',
            actionSteps: [
              '第 1 天：记录现有做法的 3 次真实耗时与痛点基线，不做任何不可逆采购或签约',
              '第 2–7 天：用借用、短租或最小验证方式完成一次完整任务交付，记录真实收益与磨合成本',
              '第 7 天晚：对照基线复核——若效率提升 ≥ 20% 且维护负担可控则转正式投入，否则立刻止损退出',
            ],
            rationale:
              '综合顾问团对收益转化成本与不可逆风险的评估，先用小样本把「直觉预期」变成「实测数据」，既不耽误进度，也能避免一次性重投入踩坑。',
            fallbackPlan:
              '若试行期间超出预算或连续两次体验倒退，立即停止试行并无缝切回原流程，保留原始资料零损失。',
            items,
            diff,
            body: [
              d.proposal.goal,
              '第 1 天记录三次基线，第 2–7 天试行并对照复核。',
              ...diff.map((x) => x.change),
              ...comments.map((v) => '纳入验证：' + v),
              note,
              revision,
            ]
              .filter(Boolean)
              .join('\n'),
            prerequisites: d.proposal.constraints,
            acceptance: '同类任务耗时中位数下降至少 20%，质量不下降。',
            stopLoss: '超出预算或连续两次质量回退立即恢复原流程。',
            prohibitions: ['未经复核不签长期协议', '不得删除原始资料'],
            conflicts:
              !d.draft && Object.keys(d.plans).length === 6 ? ['短期收益能否覆盖长期维护成本？'] : [],
          }
        }
        break
      }
      case 'review':
        out = { flags: d.flags as Flag[] }
        break
      case 'vote': {
        const against = i === 5 && d.draft.type === 'PARALLEL'
        out = {
          choice: against ? 'DEFER' : 'APPROVE',
          ids: against ? [] : d.draft.items.map((a: { id: string }) => a.id),
          reservation:
            i === 1 || against
              ? meal
                ? '记得确认当天食堂晚市开餐时间（通常 16:45–17:00），避开空跑。'
                : '试行结果不代表长期收益，建议一个月后复核。'
              : '',
        }
        break
      }
      case 'motion':
        out = /预算|超支|安全|隐私|合规|修补|缺少/.test(d.defects.join(' '))
          ? { choice: 'REPAIR', reason: '补齐边界并复核' }
          : { choice: 'MOTION_OVERRIDE_VETO', reason: '现有停止条件已覆盖该分歧，建议保留可逆试行。' }
        break
      default:
        throw Error('未知模拟任务')
    }
    const text = JSON.stringify(out)
    return {
      text,
      model: 'mock/local-' + (i < 0 ? role : i + 1),
      tokens: Math.ceil(text.length * 1.3) + 100,
      cost: 0,
    }
  }
  return { router: new Router(cfg, transport), search: async (q: string) => [sample(q)], defaultMock }
}
