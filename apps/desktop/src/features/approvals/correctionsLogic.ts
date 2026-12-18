// [申請・訂正の承認] 表示用の整形（純粋関数）。確認は「本人が申請 → 現場責任者 → 本社」の順。
import type { CorrectionItem, CorrectionStage } from './correctionsApi.js'

export type StepMark = 'done' | 'now' | 'wait' | 'ng'
export interface FlowStep { label: string; mark: StepMark; note: string }

export const TYPE_JA = { onduty: '上番', offduty: '下番' } as const
const md = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
const mdFromIso = (iso: string): string => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}` }
export const whenOf = (iso: string): string => mdFromIso(iso)

/** 「12/4 下番の訂正」「12/4 上番の押し忘れ」 */
export const titleOf = (c: CorrectionItem): string => `${md(c.work_date)} ${TYPE_JA[c.type]}の${c.current_hm === null ? '押し忘れ' : '訂正'}`

/** いま、この人ができる段階（なければ null）。本社・管理者は、現場責任者の確認待ちも進められる。 */
export function stageOf(c: CorrectionItem): CorrectionStage | null {
  if (c.can_hq) return 'hq'
  if (c.can_lead) return 'lead'
  return null
}
export function approveLabel(c: CorrectionItem): string {
  const s = stageOf(c)
  return s === 'hq' ? '承認する' : s === 'lead' ? '確認して本社へ回す' : '確認待ち'
}

/** 確認の流れ（本人が申請 → 現場責任者 → 本社） */
export function flowOf(c: CorrectionItem): FlowStep[] {
  const rejected = c.status === 'rejected'
  const rejectedAtLead = rejected && c.hq_at === null
  const lead: FlowStep = c.status === 'pending_lead'
    ? { label: '現場責任者', mark: 'now', note: '確認中' }
    : rejectedAtLead ? { label: '現場責任者', mark: 'ng', note: `${c.lead_by ?? ''} 差し戻し` }
    : { label: '現場責任者', mark: 'done', note: `${c.lead_by ?? ''} ${c.lead_at ? mdFromIso(c.lead_at) : ''}`.trim() }
  const hq: FlowStep = c.status === 'pending_hq' ? { label: '本社', mark: 'now', note: '確認中' }
    : c.status === 'approved' ? { label: '本社', mark: 'done', note: `${c.hq_by ?? ''} ${c.hq_at ? mdFromIso(c.hq_at) : ''}`.trim() }
    : rejected && !rejectedAtLead ? { label: '本社', mark: 'ng', note: `${c.hq_by ?? ''} 差し戻し` }
    : { label: '本社', mark: 'wait', note: '待ち' }
  return [{ label: '本人が申請', mark: 'done', note: mdFromIso(c.created_at) }, lead, hq]
}

export const STATUS_PILL = { pending_lead: '現場責任者の確認待ち', pending_hq: '本社の確認待ち', approved: '承認済み', rejected: '差し戻し', withdrawn: '取り下げ' } as const

/** 最も古い依頼の日付と、現場責任者の確認済み（本社待ち）の件数 */
export function queueSummary(list: CorrectionItem[]): { count: number; oldest: string | null; leadDone: number } {
  const oldest = list.length === 0 ? null : list.reduce((a, b) => (a.created_at < b.created_at ? a : b)).created_at
  return { count: list.length, oldest: oldest === null ? null : mdFromIso(oldest), leadDone: list.filter((c) => c.status === 'pending_hq').length }
}
