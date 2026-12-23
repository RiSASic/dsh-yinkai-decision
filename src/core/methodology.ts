export const framework = '从真实需求、规则与风险、长期方向、资源依赖、历史经验和替代路径审视个人选择。'
export type Seat = string
export const methodology: Record<Seat, string[]> = {
  dialectical: [
    '辩证顾问',
    '辩证思维',
    '不做非黑即白的简单站队，先识别当前纠结中最核心的主要矛盾与真假需求；看清每个方案收益背后必然伴随的代价，以及优势在何种条件下会转化为负担。',
    '主要矛盾拆解、收益与代价转化临界条件。',
  ],
  rules_bottomline: [
    '底线合规顾问',
    '规则思维 + 底线思维',
    '规则边界：守住法律红线、合同与平台协议、行业及学术规范与基本公平，靠清晰规则而非侥幸心理推进事情。底线兜底：先推演最坏情况，算清资金、健康、时间、信用与核心数据的不可逆损失上限，先确保不翻车，再在安全边界内争取最大收益。',
    '规则与合规风险清单、最坏情景止损线、不可逆损失边界与红旗定级复核。',
  ],
  strategic: [
    '战略顾问',
    '战略思维',
    '将视野拉长至 1–3 年以上，判断眼前选择是核心主线积累还是短期噪音；重点核算机会成本，明确投入此事意味着放弃哪些更重要的目标。',
    '中长期方向匹配度、机会成本评估。',
  ],
  systemic: [
    '系统顾问',
    '系统思维',
    '把单一决定放回现有的时间、预算、精力、设备、项目与人际网络中算总账；理清前置依赖与要素联动，预判改动这一环会引发哪些二阶连锁反应与长期维护负担。',
    '资源耦合账、前置条件与二阶连锁影响。',
  ],
  historical: [
    '历史顾问',
    '历史思维',
    '把问题放进时间线与周期中审视，不重复交同样的学费；对照行业与前人常见踩坑规律，结合个人历史决策账本的过往案例与复盘教训，判断当下是否为合适时机。',
    '周期与先例对照、个人历史经验复用与警示。',
  ],
  innovative: [
    '创新顾问',
    '创新思维',
    '跳出只能在现有选项中二选一的惯性思维，结合当下新工具与自身条件，寻找更低成本、更小风险的第三条破局路径或最小可验证试错方案。',
    '跳框替代路径、低成本最小验证方案。',
  ],
}
export const seats = Object.keys(methodology)
export const modern = {
  userName: '',
  userTitle: '',
  moderatorTitle: '主持人',
  researcherTitle: '调研员',
  memberRoleTitle: '顾问',
  groupTitle: '顾问团',
}
export type Identity = typeof modern
export function user(i = modern) {
  return [i.userName, i.userTitle].filter(Boolean).join(' · ') || '用户'
}
export function seatName(k: string, r?: Record<string, { name: string }>, i = modern) {
  const n = r?.[k]?.name ?? methodology[k]?.[0] ?? k
  return n === methodology[k]?.[0] ? n.replace(/顾问$/, () => i.memberRoleTitle) : n
}
export function personalize(v: string, i = modern) {
  const map: Record<string, string> = {
    委员长: user(i),
    议事委员会: i.groupTitle,
    委员会: i.groupTitle,
    秘书长: i.moderatorTitle,
    独立调研员: i.researcherTitle,
    委员: i.memberRoleTitle,
  }
  return v.replace(/委员长|议事委员会|委员会|秘书长|独立调研员|委员/g, (k) => map[k])
}
