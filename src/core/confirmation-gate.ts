import { z } from 'zod'
import { proposal, standard, speech, text, type GateKind, type Standard } from './types.js'
import { select } from './charter-engine.js'
export function gateSchema(
  kind: GateKind,
  aliases: string[],
  dynamic = false,
): z.ZodType<Standard | z.infer<typeof proposal>> {
  switch (kind) {
    case 'PROPOSAL':
      if (dynamic) return proposal
      return proposal.refine((p) => {
        try {
          select(p.tier, p.nominees)
          return true
        } catch {
          return false
        }
      }, 'L2 需两名动态顾问')
    case 'INTERVENTION':
      return standard.extend({ category: z.enum(['FACT', 'OPINION']) })
    case 'ANON_SPEECH':
      return standard.extend({
        speech: speech.refine((v) => aliases.some((a) => v.reply.includes('@' + a)), '须回应其他代号'),
      })
    case 'VETO_REASON':
      return standard.extend({ defects: z.array(text).min(1) })
  }
}
