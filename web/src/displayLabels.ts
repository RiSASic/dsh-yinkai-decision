import type { Stage, Status, Tier, ResearchMode, BudgetPolicy } from '@yinkai/core/types'

export const FLOW_STAGES: { key: Stage; label: string }[] = [
  { key: 'SUBMIT_SPLIT', label: '填写议案' },
  { key: 'CLARIFY_LOOP', label: '补充澄清' },
  { key: 'INTAKE_STANDARDIZE', label: '确认立案' },
  { key: 'RESEARCH_EVIDENCE', label: '外部调研' },
  { key: 'BLIND_ANCHOR', label: '初步判断' },
  { key: 'BLACKBOX_DISCUSS', label: '匿名讨论' },
  { key: 'PROPOSE_AND_SYNTHESIZE', label: '综合方案' },
  { key: 'VOTE_AND_FINALIZE', label: '综合表决' },
]

export const STAGE_LABELS: Record<string, string> = {
  SUBMIT_SPLIT: '填写议案',
  CLARIFY_LOOP: '补充澄清',
  INTAKE_STANDARDIZE: '确认立案',
  RESEARCH_EVIDENCE: '外部调研',
  BLIND_ANCHOR: '初步判断',
  BLACKBOX_DISCUSS: '匿名讨论',
  PROPOSE_AND_SYNTHESIZE: '综合方案',
  VOTE_AND_FINALIZE: '综合表决',
  AWAITING_CHAIRPERSON: '最终确认',
  CLOSED: '已归档',
}

export const STATUS_LABELS: Record<Status | string, string> = {
  RUNNING: '进行中',
  PAUSED_BY_HUMAN: '已暂停',
  CLARIFYING: '等待补充信息',
  AWAITING_CONFIRM: '待确认立案',
  ENTRY: '待你发言',
  FINAL: '待你终审',
  ACTION: '待登记执行',
  CLOSED: '已归档',
  CANCELLED: '已撤回',
}

export const TIER_LABELS: Record<Tier | 'AUTO' | string, string> = {
  AUTO: '自动判断',
  L1: '轻决策',
  L2: '标准决策',
  L3: '深度决策',
}

export function formatTier(tier: string, count?: number) {
  const name = TIER_LABELS[tier] ?? tier
  if (tier === 'AUTO') return name
  return count ? `${name} · ${count} 位顾问` : name
}

export const PROPOSAL_TYPE_LABELS: Record<string, string> = {
  SINGLE: '单一方案',
  MUTUALLY_EXCLUSIVE: '多选一对比',
  PARALLEL: '多项并行',
  CONDITIONAL: '分步条件执行',
}

export const RESEARCH_MODE_LABELS: Record<ResearchMode, { label: string; hint: string }> = {
  off: { label: '不需要调研', hint: '跳过网络搜索，直接基于你的背景与追问讨论（最快）' },
  auto: { label: '主持人自动判断', hint: '查参数/产品/政策时才启用，个人行程自动跳过' },
  force: { label: '强制开启调研', hint: '要求调研员检索正反两方面公开参考资料' },
}

export const BUDGET_POLICY_LABELS: Record<BudgetPolicy, string> = {
  soft_warn: '仅提醒不中断（推荐）',
  pause_before_exceed: '超限前暂停询问是否继续',
}

export const FLAG_LEVEL_LABELS: Record<string, string> = {
  BLOCK: '红线阻断',
  HOLD: '待核查',
  WARN: '风险提醒',
  INFO: '参考提示',
}

export const VOTE_STATUS_LABELS: Record<string, string> = {
  APPROVE: '赞成',
  DEFER: '建议暂缓',
  ABSTAIN: '弃权',
  ABSENT: '缺席',
  NOT_VOTED: '未进入表决',
}

export const RESOLUTION_LABELS: Record<string, string> = {
  ADOPTED: '建议采纳',
  DEFERRED: '暂缓决定',
  VETO_OVERRIDDEN: '多数坚持原方案',
}

export const ACTION_LABELS: Record<string, string> = {
  FOLLOW_RESOLUTION: '按建议执行',
  EXECUTE_WITH_ADJUSTMENT: '微调后执行',
  AUTONOMOUS_OVERRIDE: '自主另行处理',
}

export const EXECUTION_STATUS_LABELS: Record<string, string> = {
  PENDING: '待执行',
  IN_PROGRESS: '执行中',
  COMPLETED: '已完成',
  ABANDONED: '已放弃',
}

export const MSG_TAG_LABELS: Record<string, string> = {
  CLARIFY_ASK: '主动追问',
  CLARIFY_ANSWER: '已补充细节',
  ANCHOR: '初步判断',
  BLACKBOX_MSG: '匿名讨论',
  MEMBER_PLAN: '方案建议',
  SELF: '我的匿名发言',
  EVIDENCE: '调研简报',
  PROPOSAL_STD: '立案摘要',
  DRAFT_V2: '综合方案',
  DRAFT_V3: '修订方案',
  FLAG_REVIEW: '风险复核',
  VETO_MOTION: '复议意见',
  ABSENT: '本轮未响应',
}

export const TASK_LABELS: Record<string, string> = {
  CLARIFY: '关键信息排查',
  PROPOSAL: '立案整理',
  INTERVENTION: '插话整理',
  ANON_SPEECH: '匿名发言转译',
  VETO_REASON: '否决意见整理',
  research: '外部网络调研',
  anchor: '顾问初步判断',
  discuss: '匿名讨论',
  plans: '顾问方案建议',
  draft: '综合结论撰写',
  review: '底线风险复核',
  vote: '综合表决',
  motion: '否决复议',
  MAGI: '专项裁断',
}

export const CODE_LABELS: Record<string, string> = {
  OK: '成功',
  TIMEOUT: '响应超时',
  INVALID_JSON: '输出格式异常',
  UNAVAILABLE: '暂不可用',
  COOLDOWN: '短暂冷却',
  TRANSPORT: '连接异常',
}

export function sanitizeText(value?: string | null): string {
  if (!value) return ''
  return String(value)
    .replace(/\brawText\.objectiveFacts\b/g, '背景与事实')
    .replace(/\brawText\.valueConstraints\b/g, '目标与限制')
    .replace(/\brawText\b/g, '原始描述')
    .replace(/\bobjectiveFacts\b/g, '背景与事实')
    .replace(/\bvalueConstraints\b/g, '目标与限制')
    .replace(/\bchairpersonSeal\b/g, '会前预判')
    .replace(/\bNEED_FACT\b/g, '待确认信息')
    .replace(/\bVETO_OVERRIDDEN\b/g, '多数坚持原方案')
    .replace(/\bADOPTED\b/g, '建议采纳')
    .replace(/\bDEFERRED\b/g, '暂缓决定')
    .replace(/\bFOLLOW_RESOLUTION\b/g, '按建议执行')
    .replace(/\bEXECUTE_WITH_ADJUSTMENT\b/g, '微调后执行')
    .replace(/\bAUTONOMOUS_OVERRIDE\b/g, '自主另行处理')
    .replace(/\bPENDING\b/g, '待执行')
}
