// [勤務員アプリ・申請] 確認の進み具合の表示用（純粋関数）。訂正も休暇も「本人 → 現場責任者 → 本社」の順に確認される。
import type { Correction } from './requestsApi.js'

export type StepMark = 'done' | 'now' | 'wait' | 'ng'
export interface Step { label: string; mark: StepMark; text: string }

/** 訂正の依頼の確認の進み具合 */
export function correctionSteps(c: Correction): Step[] {
  const rejected = c.status === 'rejected'
  const leadDone = c.status !== 'pending_lead' && !(rejected && c.lead_at !== null && c.hq_at === null && c.lead_by === null)
  const stage: 'lead' | 'hq' | 'end' = c.status === 'pending_lead' ? 'lead' : c.status === 'pending_hq' ? 'hq' : 'end'
  const lead: Step = { label: '現場責任者が確認', mark: stage === 'lead' ? 'now' : rejected && c.hq_at === null && c.lead_at !== null && !leadDone ? 'ng' : 'done', text: stage === 'lead' ? '確認中' : '✓ 済' }
  const hq: Step = { label: '本社が確認', mark: stage === 'hq' ? 'now' : stage === 'lead' ? 'wait' : c.status === 'approved' ? 'done' : 'ng', text: stage === 'hq' ? '確認中' : stage === 'lead' ? '待ち' : c.status === 'approved' ? '✓ 済' : '差し戻し' }
  return [lead, hq]
}

/** 休暇（既存の状態名）の確認の進み具合 */
export function leaveSteps(status: '申請中' | '現場承認' | '会社承認' | '却下'): Step[] {
  if (status === '却下') return [{ label: '現場責任者が確認', mark: 'ng', text: '差し戻し' }, { label: '本社が確認', mark: 'wait', text: '—' }]
  return [
    { label: '現場責任者が確認', mark: status === '申請中' ? 'now' : 'done', text: status === '申請中' ? '確認中' : '✓ 済' },
    { label: '本社が確認', mark: status === '現場承認' ? 'now' : status === '会社承認' ? 'done' : 'wait', text: status === '現場承認' ? '確認中' : status === '会社承認' ? '✓ 済' : '待ち' },
  ]
}

export const TYPE_LABEL = { onduty: '上番', offduty: '下番' } as const
const md = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
export const mdOf = md

/** 「12/4 下番の訂正」 */
export function correctionTitle(c: Correction): string { return `${md(c.work_date)} ${TYPE_LABEL[c.type]}の${c.current_hm === null ? '押し忘れ' : '訂正'}` }
/** 「下番 17:05 → 17:35」。いまの記録がなければ「下番 記録なし → 17:35」 */
export function correctionDiff(c: Correction): string { return `${TYPE_LABEL[c.type]} ${c.current_hm ?? '記録なし'} → ${c.requested_hm}` }

/** 入力チェック（最終的な検査はDB）。問題なければ null。 */
export function checkCorrection(date: string, hm: string, reason: string, today: string): string | null {
  if (date === '') return '日付を選んでください'
  if (date > today) return '訂正できるのは、きょうまでの日です'
  if (date < shiftDays(today, -31)) return '訂正を依頼できるのは、31日前までの日です'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) return '時刻を入力してください（例: 17:35）'
  if (reason.trim() === '') return '理由を入力してください'
  if (reason.length > 300) return '理由は300文字までです'
  return null
}
export function shiftDays(date: string, delta: number): string {
  const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + delta)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
