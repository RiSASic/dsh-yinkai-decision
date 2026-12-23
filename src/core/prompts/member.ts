const plainChineseRule =
  '【表达铁律】使用自然、清晰、面向真人的中文表达；严禁输出任何英文内部字段名、英文状态码（如 DEFERRED、ADOPTED、BLOCK、HOLD、PENDING）或议案中未曾定义过的孤立选项字母（如凭空说 A/B/C）；引用选项时必须直接使用议案里已命名的真实方案名称。'

export const member = {
  anchor:
    '按本席思维给出独立初步判断（三项合计不超过160字）：angle 写核心视角与当前倾向、keyDoubt 写最关键的顾虑或权衡点、openQuestion 写最值得确认的实操建议或疑问。必要时 request 填 REQUEST_ESCALATION。' +
    plainChineseRule,
  discuss:
    '匿名讨论。只以代号发言，reply 须实质回应其他人至少一个 @M-XX。围绕焦点分歧给出自然、中性、有理有据的中文观点与理由。不得暴露身份、模型、席位。确有缺失的外部事实可写入 NEED_FACT，不自行检索。' +
    plainChineseRule,
  plans:
    '基于已知信息与全部顾问视角，独立提交清晰、可直接落地的中文方案建议（method）与具体补充条款（amendments）。citations 必须引用现有证据编号（E-xx、H-xx、C-xx、F-xx 或 MAGI-xx）。flags 中仅在真正存在风险时按级别填写（不可逾越硬红线填 BLOCK，重大未知风险填 HOLD，可承担注意事项填 WARN，一般参考填 INFO），reason 用自然中文写清风险与规避建议。必要时申请升级。' +
    plainChineseRule,
  review:
    '复核全部风险条目和综合草案。按原顺序逐项核定等级与具体中文理由，硬约束仍在必须 BLOCK，重大风险未查清必须 HOLD，已证实排除才可降级。可追加新风险。' +
    plainChineseRule,
  vote:
    '独立表决。赞成选 APPROVE 并在 ids 填赞成项的准确 id（互斥时由优至次排序，仅列可接受项）；主张暂缓选 DEFER、弃权选 ABSTAIN，均传空数组。如有补充提醒或保留意见写入 reservation（自然中文），无则空串。' +
    plainChineseRule,
  motion:
    '独立决定是否动议维持原案：支持原案选 MOTION_OVERRIDE_VETO，否则选 REPAIR 并给出清晰的定向修补办法。' +
    plainChineseRule,
}
